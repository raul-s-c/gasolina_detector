# Gasolina cerca

PWA móvil para encontrar las gasolineras más baratas alrededor de una ubicación en España. No usa cuentas, base de datos ni servidor: la búsqueda y el cálculo se hacen en el teléfono y el último conjunto de precios queda disponible sin conexión.

## Probar en local

La aplicación es estática. Puedes servirla con cualquier servidor HTTP:

```bash
python -m http.server 4173
```

Abre `http://localhost:4173`. La geolocalización funciona en `localhost` o bajo HTTPS.

## Instalar en el móvil

Una vez publicada mediante GitHub Pages, abre la URL en el teléfono y usa **Añadir a pantalla de inicio** (Safari en iPhone) o **Instalar aplicación** (Chrome en Android).

## Actualizar precios

Sustituye `data/stations.json` por una nueva instantánea con la misma estructura (`actualizado`, `columnas` y `municipios`) y cambia la versión de `CACHE` en `sw.js` para forzar la actualización offline.
