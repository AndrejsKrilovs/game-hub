package krilovs.andrejs.xo;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Прозрачный прокси /xo/ws → Node.js-бэкенд. Браузер видит один порт и одну сессионную защиту Spring Security,
 * сообщения пересылаются как есть в обе стороны.
 * <p>
 * К Node подключается WebSocket-клиент JDK: клиент Tomcat после простоя зависал на рукопожатии до таймаута.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class XoWebSocketProxy extends TextWebSocketHandler {

  private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
  private static final int SEND_TIME_LIMIT_MS = 10_000;
  private static final int SEND_BUFFER_LIMIT_BYTES = 512 * 1024;

  private final XoProperties properties;
  private final HttpClient httpClient = HttpClient.newHttpClient();
  private final Map<String, WebSocket> upstreams = new ConcurrentHashMap<>();

  @Override
  public void afterConnectionEstablished(@NonNull WebSocketSession session) {
    // Сообщения Node-бэкенда приходят из другого потока, чем ответы самого Spring: отправка идёт через потокобезопасную обёртку
    var client = new ConcurrentWebSocketSessionDecorator(session, SEND_TIME_LIMIT_MS, SEND_BUFFER_LIMIT_BYTES);

    try {
      var builder = httpClient.newWebSocketBuilder().connectTimeout(CONNECT_TIMEOUT);

      // Origin нужен Node-бэкенду, чтобы собрать ссылку-приглашение на правильный адрес
      var origin = session.getHandshakeHeaders().getOrigin();
      if (origin != null) {
        builder.header("Origin", origin);
      }

      var upstream = builder
        .buildAsync(upstreamUri(session), new UpstreamListener(client))
        .get(CONNECT_TIMEOUT.toSeconds() + 1, TimeUnit.SECONDS);
      upstreams.put(session.getId(), upstream);
    }
    catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      fail(session);
    }
    catch (ExecutionException | TimeoutException e) {
      fail(session);
    }
  }

  @Override
  protected void handleTextMessage(@NonNull WebSocketSession session, @NonNull TextMessage message) {
    var upstream = upstreams.get(session.getId());
    if (upstream == null || upstream.isOutputClosed()) {
      return;
    }

    // JDK-сокет не принимает новую отправку, пока не завершилась предыдущая
    synchronized (upstream) {
      upstream.sendText(message.getPayload(), true).join();
    }
  }

  @Override
  public void afterConnectionClosed(@NonNull WebSocketSession session, @NonNull CloseStatus status) {
    var upstream = upstreams.remove(session.getId());
    if (upstream != null && !upstream.isOutputClosed()) {
      upstream.sendClose(WebSocket.NORMAL_CLOSURE, "");
    }
  }

  private URI upstreamUri(WebSocketSession session) {
    var query = session.getUri() == null ? null : session.getUri().getRawQuery();
    var scheme = properties.secure() ? "wss" : "ws";
    return URI.create(scheme + "://" + hostForUri() + ":" + properties.port() + "/xo/ws" + (query == null ? "" : "?" + query));
  }

  /** IPv6-адрес в URI нужно заключать в квадратные скобки. */
  private String hostForUri() {
    var host = properties.effectiveHost();
    return host.contains(":") && !host.startsWith("[") ? "[" + host + "]" : host;
  }

  private void fail(WebSocketSession session) {
    log.warn("Бэкенд XO недоступен ({}:{}): не собран или не запущен", properties.effectiveHost(), properties.port());
    try {
      var message = Map.of("type", "ERROR", "payload", Map.of("message", "Сервер игры недоступен"));
      session.sendMessage(new TextMessage(new ObjectMapper().writeValueAsString(message)));
    }
    catch (IOException ignored) {
      // клиент уже ушёл
    }
    closeQuietly(session, CloseStatus.SERVER_ERROR);
  }

  private static void closeQuietly(WebSocketSession session, CloseStatus status) {
    if (!session.isOpen()) {
      return;
    }

    try {
      session.close(status);
    }
    catch (IOException e) {
      log.debug("Не удалось закрыть сессию {}: {}", session.getId(), e.getMessage());
    }
  }

  private static CloseStatus forwardable(int code, String reason) {
    return switch (code) {
      case 1004, 1005, 1006, 1015 -> CloseStatus.NORMAL;
      default -> new CloseStatus(code, reason);
    };
  }

  /** Сообщения от Node-бэкенда пересылаются браузеру; закрытие upstream закрывает и клиента. */
  @RequiredArgsConstructor
  private static final class UpstreamListener implements WebSocket.Listener {

    private final WebSocketSession client;
    private final StringBuilder buffer = new StringBuilder();

    @Override
    public CompletionStage<?> onText(WebSocket upstream, CharSequence data, boolean last) {
      buffer.append(data);
      if (last) {
        var text = buffer.toString();
        buffer.setLength(0);

        if (client.isOpen()) {
          try {
            client.sendMessage(new TextMessage(text));
          }
          catch (IOException | RuntimeException e) {
            log.debug("Не удалось переслать сообщение клиенту {}: {}", client.getId(), e.getMessage());
          }
        }
      }

      upstream.request(1);
      return null;
    }

    @Override
    public CompletionStage<?> onClose(WebSocket upstream, int statusCode, String reason) {
      closeQuietly(client, forwardable(statusCode, reason));
      return null;
    }

    @Override
    public void onError(WebSocket upstream, Throwable error) {
      log.debug("Ошибка соединения с бэкендом XO: {}", error.toString());
      closeQuietly(client, CloseStatus.SERVER_ERROR);
    }
  }
}
