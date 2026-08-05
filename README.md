# Gasolina cerca

PWA móvil para encontrar las gasolineras más baratas alrededor de una ubicación en España. No usa cuentas, base de datos ni servidor: la búsqueda y el cálculo se hacen en el teléfono y el último conjunto de precios queda disponible sin conexión.

Permite buscar por nombre completo o parcial, por palabras en cualquier orden y por código postal. La búsqueda postal usa Nominatim cuando hay conexión; el resto de búsquedas y los precios funcionan con los datos incluidos en la aplicación.

Las estaciones favoritas se guardan en `localStorage`, sin cuentas ni servidor. El modo Ruta usa Nominatim para resolver salida y destino y OSRM para comparar el trayecto base con una parada en cada estación candidata; ordena las opciones combinando el coste de un depósito de 50 L, el combustible del desvío y el tiempo adicional.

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
