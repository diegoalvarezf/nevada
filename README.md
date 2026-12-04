<p align="center"><img src="build/icon.png" width="96" alt=""></p>

<h1 align="center">Nevada ❄️</h1>

<p align="center">Nieve que cae sobre tu escritorio y se acumula encima de las ventanas.<br>Gratis y de código abierto, para macOS y Windows.</p>

---

## Qué hace

- **Cae**: cada copo lleva su propio ritmo y se balancea con la brisa.
- **Se acumula** encima de las ventanas, con los bordes redondeados, y en la parte de abajo de la pantalla. Solo en la parte que se ve: si una ventana tapa a otra, la nieve no se mete por debajo.
- **Resbala**: mueve una ventana y su nieve cae; ciérrala o minimízala y se cae de golpe, en trozos que revientan en polvo al aterrizar.
- **El cursor la aparta**: pasa el ratón por un montón y salpica.
- **Se derrite** poco a poco (opcional), así nunca se come la pantalla.
- **No sale en capturas** ni al compartir pantalla, salvo que lo actives.
- **Modos**: nieve, hojas de otoño y flor de cerezo.
- **Decoración navideña** (opcional, apagada por defecto): un árbol pixelado con luces plantado en la nieve de abajo, que se va cubriendo de nieve, y el trineo de Papá Noel cruzando la pantalla cada pocos minutos y soltando nieve que se acumula donde cae.
- Se pausa cuando bloqueas el equipo o se suspende.

Todo se controla desde el icono ❄️ de la barra de menús (macOS) o de la bandeja del sistema (Windows): intensidad, opacidad, dónde acumular, modo, decoración navideña, limpiar la nieve y abrir al iniciar sesión. En Windows, un clic en el icono activa o desactiva la nieve.

## Instalar

Descarga el instalador de la última versión en [Releases](../../releases).

> **macOS**: la app no está firmada. La primera vez, haz clic derecho sobre Nevada → **Abrir** → **Abrir**.
> **Windows**: SmartScreen puede avisar; pulsa **Más información → Ejecutar de todas formas**.

## Desarrollo

```bash
npm install
npm start            # arranca la app
npm run dist:mac     # genera el .dmg en dist/
npm run dist:win     # genera el instalador .exe en dist/
npm run icons        # vuelve a generar los iconos
```

Para probar la física sin tocar tu escritorio hay un banco de pruebas con ventanas falsas que puedes arrastrar y cerrar. Sirve la carpeta (por ejemplo `npx serve .`) y abre `/dev/preview.html`.

Al subir una etiqueta `v*` (por ejemplo `git tag v0.1.0 && git push --tags`), GitHub Actions compila los instaladores de macOS y Windows y los deja en una release en borrador.

### Cómo funciona

| Archivo | Qué hace |
| --- | --- |
| `src/main.js` | Crea una ventana transparente por pantalla (siempre encima, deja pasar los clics y está excluida de las capturas), lee cada 250 ms la posición de las demás ventanas con [`get-windows`](https://github.com/sindresorhus/get-windows) y monta el menú. |
| `src/overlay.js` | La física. Cada ventana tiene un mapa de alturas (una columna cada 4 px). Los copos que cruzan el borde superior visible de una ventana se depositan en él; el montón se reparte según un ángulo de reposo, baja hacia los bordes y se derrite. Si una ventana se mueve o desaparece, su montón se convierte en trozos con gravedad. |
| `src/decor.js` | La decoración navideña: el árbol (sus pisos son superficies más, así que acumulan nieve y el cursor la aparta) y el trineo, que suelta nieve con la misma física. |
| `web/snow.js` | Versión para páginas web (ver abajo). |

## Para tu web

`web/snow.js` es una versión independiente para cualquier página: nieve que se acumula encima de los elementos que elijas, con un botón ❄️ para apagarla. Respeta `prefers-reduced-motion`.

```html
<script src="snow.js" defer data-targets="header, .card" data-flakes="120"></script>
```

## Licencia

[MIT](LICENSE)
