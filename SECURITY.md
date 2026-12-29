# Política de Seguridad

## Arquitectura 100% local (cero red)

**OMNIESFERA** ejecuta toda la síntesis generativa, el revelado Cianotipia, la grabación de video y las exportaciones **íntegramente en el navegador del usuario**:

- **`connect-src 'none'` en CSP**: el navegador bloquea cualquier petición `fetch`, `XHR`, `WebSocket` o `sendBeacon`. Ningún proyecto, frame, video ni texto sale del dispositivo.
- **Cero dependencias de ejecución**: no instala paquetes npm de terceros, eliminando riesgos en la cadena de suministro.
- **Política de Seguridad de Contenidos (CSP) estricta**: `default-src 'none'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `media-src blob:` únicamente para previsualización local si aplica, sin scripts en línea, sin `eval()`/`new Function`, sin atributos `style=""` en HTML y sin `innerHTML`.
- **Protección contra polución de prototipos y JSON DoS** (`src/security.js`): al importar proyectos `.json`, se valida extensión y límite de 512 KB, se eliminan claves peligrosas (`__proto__`, `constructor`, `prototype`), se acotan los puntos de automatización y se sanean colores hex, rampas y nombres de archivo.

## Reporte de vulnerabilidades

Si detectas un problema de seguridad, abre un Security Advisory privado en el repositorio de GitHub antes de divulgarlo públicamente.
