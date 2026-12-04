package krilovs.andrejs.xo;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;

/** Запускает Node.js-бэкенд крестиков-ноликов как дочерний процесс и останавливает его вместе со Spring. */
@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(prefix = "app.xo", name = "autostart", havingValue = "true")
public class XoBackendProcess {
  private static final long STOP_TIMEOUT_SECONDS = 5;
  private final XoProperties properties;

  private Process process;

  @PostConstruct
  void start() {
    var script = Path.of(properties.script()).toAbsolutePath();
    if (!Files.isRegularFile(script)) {
      return;
    }

    var builder = new ProcessBuilder(properties.nodeCommand(), script.toString()).inheritIO();
    builder.environment().put("XO_PORT", String.valueOf(properties.port()));
    builder.environment().put("XO_HOST", properties.effectiveHost());

    try {
      process = builder.start();
    }
    catch (IOException e) {
      log.warn("Не удалось запустить бэкенд XO командой '{}': {}", properties.nodeCommand(), e.getMessage());
      return;
    }

    process.onExit().thenAccept(exited -> log.warn("Бэкенд XO завершился с кодом {}", exited.exitValue()));
  }

  @PreDestroy
  void stop() throws InterruptedException {
    if (process == null || !process.isAlive()) {
      return;
    }

    process.destroy();
    if (!process.waitFor(STOP_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
      process.destroyForcibly();
    }
  }
}
