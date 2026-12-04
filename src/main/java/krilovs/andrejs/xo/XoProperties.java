package krilovs.andrejs.xo;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Настройки Node.js-бэкенда крестиков-ноликов.
 *
 * @param autostart   запускать ли Node-процесс вместе со Spring
 * @param host        адрес Node-бэкенда (по умолчанию localhost; для удалённого хоста отключите autostart)
 * @param port        порт, на котором Node-процесс слушает WebSocket
 * @param secure      подключаться по wss вместо ws
 * @param nodeCommand команда или путь к node
 * @param script      путь к собранному серверу (xo-backend/dist/server.js)
 */
@ConfigurationProperties(prefix = "app.xo")
public record XoProperties(
  @DefaultValue("true") boolean autostart,
  @DefaultValue("127.0.0.1") String host,
  @DefaultValue("3001") int port,
  @DefaultValue("false") boolean secure,
  @DefaultValue("node") String nodeCommand,
  @DefaultValue("xo-backend/dist/server.js") String script
) {

  /** "localhost" может указывать то на ::1, то на 127.0.0.1, поэтому Node и прокси договариваются об IPv4-адресе. */
  public String effectiveHost() {
    return "localhost".equalsIgnoreCase(host) ? "127.0.0.1" : host;
  }
}
