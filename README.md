# Synth Visual

Sintetizador visual de caracteres y revelado Cianotipia en el navegador, con interfaz limpia estilo iOS (modo claro/oscuro adaptable):

- **Síntesis generativa:** 4 capas, 16 efectos, 6 modos de mezcla, 4 LFOs y línea de tiempo con automatización.
- **Revelado Cianotipia en tiempo real:** modos **Directo**, **Tramado (Dither)** (Atkinson, Floyd–Steinberg, Bayer 4×4/8×8, Puntos, Ruido, Umbral), **ASCII por luminancia** y **Halftone** (Punto, Cuadrado, Rombo, Línea).
- **Color, tono y óptica:** 8 paletas listas, bitono/tritono, mezcla RGB, brillo/contraste/gamma/autoniveles, Sobel/desenfoque/nitidez, scanlines, grano, viñeta, glow, simetría y zoom.
- **Random completo y acotado:** aleatoriza toda la escena y el revelado respetando topes seguros de rendimiento (`src/random.js`) para evitar saturar GPU/CPU, con botón **Deshacer**.
- **Exportación local:** PNG, JPG, WEBP en tamaños estándar (hasta 2048×2048), `.txt` ASCII y proyectos JSON.

**Usar:** https://gabisalasok.github.io/synth-visual/

## Desarrollo

```bash
python -m http.server 8080   # abrir http://localhost:8080
npm test                     # Node 20+
```
