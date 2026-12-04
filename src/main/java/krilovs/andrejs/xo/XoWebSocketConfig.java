package krilovs.andrejs.xo;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

import java.util.List;

@Configuration
@EnableWebSocket
public class XoWebSocketConfig implements WebSocketConfigurer {

  private static final String WS_PATH = "/xo/ws";

  private final XoWebSocketProxy proxy;
  private final List<String> allowedOrigins;

  public XoWebSocketConfig(XoWebSocketProxy proxy, @Value("${app.websocket.allowed-origins:}") List<String> allowedOrigins) {
    this.proxy = proxy;
    this.allowedOrigins = allowedOrigins;
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    var registration = registry.addHandler(proxy, WS_PATH);

    var origins = allowedOrigins.stream()
      .map(String::trim)
      .filter(origin -> !origin.isBlank())
      .toArray(String[]::new);

    if (origins.length > 0) {
      registration.setAllowedOriginPatterns(origins);
    }
  }
}
