# Gasolina cerca

PWA móvil y estática para comparar precios de gasolineras en España, guardar favoritas y encontrar una parada conveniente durante un viaje. No necesita usuarios, base de datos ni servidor propio.

- Aplicación: https://raul-s-c.github.io/gasolina_detector/
- Repositorio: https://github.com/raul-s-c/gasolina_detector
- Rama publicada: `main`

## Retomar el proyecto en otro PC

### 1. Requisitos

- [Git](https://git-scm.com/downloads)
- Python 3, solo para levantar un servidor local
- Un navegador moderno
- Acceso a la cuenta de GitHub `raul-s-c` para publicar cambios

No hay que instalar Node.js ni ejecutar `npm install`: el proyecto utiliza HTML, CSS y JavaScript nativos.

### 2. Descargar el proyecto

En PowerShell, Terminal o Git Bash:

```bash
git clone https://github.com/raul-s-c/gasolina_detector.git
cd gasolina_detector
git status
```

`git status` debe indicar que estás en `main` y que no hay cambios pendientes.

Si el repositorio ya existe en el nuevo PC:

```bash
cd gasolina_detector
git pull origin main
```

### 3. Ejecutarlo en local

Desde la carpeta raíz del repositorio:

```bash
python -m http.server 4173
```

Abre http://localhost:4173. No abras `index.html` directamente: la PWA, el service worker y la geolocalización necesitan un servidor HTTP. La geolocalización funciona en `localhost` y, en producción, mediante HTTPS.

Para detener el servidor, vuelve a la terminal y pulsa `Ctrl+C`.

### 4. Publicar cambios

Después de probarlos:

```bash
git status
git add README.md index.html app.js styles.css sw.js manifest.webmanifest data/stations.json
git commit -m "Descripción breve del cambio"
git push origin main
```

Incluye en `git add` únicamente los archivos que hayas modificado. Cada `push` a `main` activa automáticamente `.github/workflows/pages.yml` y publica GitHub Pages. El progreso se consulta en la pestaña **Actions** del repositorio.

## Qué hace la aplicación

- Busca estaciones por municipio completo o parcial, palabras en cualquier orden y código postal.
- Usa la ubicación del teléfono para ordenar por cercanía.
- Compara gasolina 95, gasolina 98, diésel, diésel premium y GLP.
- Guarda combustible, radio, última ubicación y favoritas en `localStorage`.
- Abre una estación en Google Maps.
- Se instala como aplicación en Android o iPhone gracias al manifiesto y al service worker.
- Consulta precios oficiales vigentes de MITECO al abrir o actualizar, y mantiene la última copia disponible sin conexión.
- Calcula rutas y recomienda paradas combinando precio y desvío.

## Arquitectura

Todo se ejecuta en el navegador:

| Archivo o carpeta | Responsabilidad |
| --- | --- |
| `index.html` | Documento base y metadatos de la PWA |
| `app.js` | Estado, búsquedas, geolocalización, favoritas, rutas y renderizado |
| `styles.css` | Diseño adaptable para móvil y escritorio |
| `data/stations.json` | Instantánea local de respaldo de estaciones y precios |
| `manifest.webmanifest` | Nombre, iconos y configuración instalable |
| `sw.js` | Caché offline y actualización de archivos |
| `icons/` | Iconos de navegador, Android e iPhone |
| `.github/workflows/pages.yml` | Despliegue automático en GitHub Pages |

No hay compilación, dependencias de terceros instaladas ni variables de entorno.

## Datos de gasolineras

`data/stations.json` tiene esta forma compacta:

```json
{
  "actualizado": "AAAA-MM-DD",
  "columnas": ["rotulo", "direccion", "lat", "lon", "gasolina_95_e5"],
  "municipios": {
    "Municipio (Provincia)": [
      ["MARCA", "DIRECCIÓN", 41.0, 2.0, 1.599]
    ]
  }
}
```

El orden real de cada estación lo define `columnas`; no se deben reordenar valores sin actualizar esa lista. Un precio no disponible se representa con `null`.

La aplicación intenta descargar precios vigentes desde el API REST oficial de MITECO:

```text
https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/
```

Si la descarga funciona, transforma esos datos al formato compacto interno y guarda una copia en `localStorage` para poder seguir funcionando sin conexión. Si falla la red o el servicio oficial, usa la última copia oficial guardada; si no existe, usa `data/stations.json`.

Cada precio visible muestra la fecha y hora de la fuente usada. La fecha procede del campo `Fecha` publicado por MITECO; la instantánea local solo incluye fecha.

Para actualizar la instantánea local de respaldo:

1. Genera o sustituye `data/stations.json` conservando la estructura.
2. Actualiza `actualizado`.
3. Incrementa el nombre de `CACHE` en `sw.js`, por ejemplo de `gasolina-cerca-v9` a `gasolina-cerca-v10`.
4. Prueba búsquedas, tipos de combustible y modo sin conexión.
5. Publica el cambio en `main`.

El cambio de versión de caché es importante: obliga a los teléfonos que ya tienen instalada la aplicación a descargar la nueva instantánea.

## Cómo funciona el modo Ruta

1. Intenta encontrar salida y destino entre los municipios locales.
2. Si no hay coincidencia, geocodifica el texto con Nominatim/OpenStreetMap.
3. OSRM calcula el trayecto directo.
4. La aplicación selecciona estaciones cercanas al corredor de la ruta.
5. OSRM mide el recorrido pasando por cada candidata.
6. Se ordenan las opciones mediante una puntuación que combina:
   - coste de 50 litros;
   - combustible consumido por el desvío, estimando 7 L/100 km;
   - tiempo adicional, valorado en 0,35 € por minuto.

Se muestran hasta diez opciones y se descartan desvíos excesivos. **Nominatim y OSRM son servicios públicos externos**, por lo que el modo Ruta requiere conexión y puede fallar o limitar peticiones temporalmente. Las búsquedas locales, precios y favoritas no dependen de ellos.

## Persistencia y privacidad

La aplicación no envía favoritos ni preferencias a ningún servidor propio. Se guardan en el `localStorage` del navegador y no se sincronizan entre dispositivos. Al borrar los datos del sitio o desinstalar la PWA pueden perderse.

Las consultas de código postal o lugares se envían a Nominatim, y las coordenadas de las rutas se envían a OSRM. La ubicación cercana se procesa en el navegador.

## Instalación en el teléfono

- Android/Chrome: abre la web y pulsa **Instalar aplicación** o el botón **Instalar** de la propia página.
- iPhone/Safari: abre **Compartir** y selecciona **Añadir a pantalla de inicio**.

Si después de un despliegue aparece una versión antigua, cierra y vuelve a abrir la PWA. Como último recurso, elimina sus datos del navegador y reinstálala.

## Comprobaciones antes de publicar

- La consola del navegador no muestra errores.
- Buscar `roquetes` encuentra `Les Roquetes`.
- La búsqueda por código postal devuelve una ubicación válida.
- La geolocalización aceptada y rechazada muestran estados comprensibles.
- Los combustibles y el radio cambian los resultados.
- Marcar una favorita persiste después de recargar.
- Una ruta real muestra duración, desvío y enlaces a Google Maps.
- La vista no tiene desplazamiento horizontal a 390 px de ancho.
- La aplicación se abre sin conexión después de una primera visita.
- `CACHE` se ha incrementado si cambió código, estilos, iconos o datos importantes.

Comprobación rápida de sintaxis si hay Node.js disponible:

```bash
node --check app.js
node --check sw.js
```

## Flujo recomendado para una nueva sesión

```bash
git pull origin main
python -m http.server 4173
# realizar y probar cambios
git diff --check
git status
git add <archivos modificados>
git commit -m "Descripción del cambio"
git push origin main
```

Después, confirma en GitHub Actions que **Publicar en GitHub Pages** termina correctamente y revisa la aplicación publicada.

## Limitaciones conocidas

- Los precios en vivo dependen del API oficial de MITECO y de que cada estación haya comunicado correctamente sus cambios.
- Si no hay conexión, la aplicación usa la última copia oficial guardada o la instantánea local de respaldo.
- Las favoritas viven solamente en el dispositivo y navegador actuales.
- El modo Ruta depende de la disponibilidad de Nominatim y del servidor público de OSRM.
- La recomendación de ruta es orientativa: no conoce el nivel real del depósito, consumo del vehículo, tráfico en tiempo real, peajes ni autonomía.
- No se garantiza que el horario incluido en los datos siga vigente.

## Estado de referencia

La versión de partida documentada incluye búsqueda flexible y postal, instalación PWA, favoritas y modo Ruta. El commit que introdujo favoritas y rutas fue `282dc5b` (`Añadir favoritos y modo ruta`).
