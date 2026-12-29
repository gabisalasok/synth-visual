# OMNIESFERA

Sintetizador visual generativo y revelado Cianotipia en el navegador, con interfaz vertical minimalista clara/oscura:

- **Síntesis generativa:** 4 capas, 16 efectos vectoriales, 6 modos de mezcla, 4 LFOs y línea de tiempo con automatización.
- **Revelado Cianotipia en tiempo real:** modos **Directo**, **Tramado (Dither)** (Atkinson, Floyd–Steinberg, Bayer 4×4/8×8, Puntos, Ruido, Umbral), **ASCII por luminancia** y **Halftone** (Punto, Cuadrado, Rombo, Línea).
- **Captura HD exacta desde código y Video limpio:** captura el frame exacto congelado recalculado matemáticamente en HD (PNG/JPG/WEBP), exportación `.txt` ASCII y grabación directa de video desde el lienzo sin botones ni superposiciones.
- **Random acotado por presupuesto CPU/GPU:** aleatoriza la escena completa respetando topes seguros (`src/random.js`) y gobernador dinámico `< 200%` CPU, con botón **Deshacer**.

**Usar:** https://gabisalasok.github.io/synth-visual/

## Desarrollo

```bash
python -m http.server 8080   # abrir http://localhost:8080
npm test                     # Node 20+
```
