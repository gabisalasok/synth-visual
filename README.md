# Synth Visual

Sintetizador visual de caracteres en el navegador: 4 capas, 16 efectos, 4 LFO, automatización, presets y proyectos en JSON. Sin dependencias ni servidor.

**Usar:** https://gabisalasok.github.io/synth-visual/

## Random

Cambia capas activas, efectos, mezclas, los 11 parámetros, los LFO, el texto fuente, la interpolación y los valores de la automatización ya dibujada. **Deshacer** vuelve al estado anterior.

No toca la duración ni los FPS. Sus topes (`src/random.js`) evitan saturar el equipo: máximo 3 capas, densidad 65 y tamaño 30. Los faders manuales conservan el rango completo.

## Desarrollo

```bash
python -m http.server 8080   # abrir http://localhost:8080
npm test                     # Node 20+
```
