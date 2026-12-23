# Relevo

**[Abrir la demostración](https://relevo-workflow-builder.vercel.app)** · [Read in English](README.md)

Un constructor visual de automatizaciones. Conectas bloques en una línea, como en un mapa de metro, y ves datos reales viajar de uno a otro: llega un pedido, pasa de $100, se crea la factura, se guarda la fila y se avisa al equipo.

![Una ejecución en curso: el bloque de la factura falló a propósito y está por intentar de nuevo](docs/retry.png)

> Este es un proyecto de demostración. Relevo es una marca ficticia y todos los datos son inventados. No hay clientes reales detrás.

## Pruébalo en 20 segundos

1. Abre la demostración en una computadora y escanea el código QR con tu celular.
2. Envía el formulario desde el celular.
3. Mira la pantalla grande. «Crear factura» falla dos veces a propósito, espera, lo intenta de nuevo sola, y aparecen el PDF, la fila de la tabla y el aviso al equipo.

¿Sin celular a mano? El mismo formulario está a la derecha.

## Qué hace

- **Lienzo** para arrastrar, conectar, mover, duplicar y borrar bloques, con zoom, selección múltiple, deshacer, rehacer y orden automático. Todo funciona también con el teclado.
- **Nueve bloques**: formulario, webhook y horario para empezar; condición y transformar para la lógica; PDF, fila en tabla, llamada a una API y aviso al equipo como acciones.
- **Datos que se eligen de una lista** con valores de ejemplo, sin escribir código.
- **Validación en el propio bloque**. Un flujo con un ciclo, un bloque suelto o un campo vacío explica qué pasa y no se puede activar.
- **Ejecución en vivo e historial**: lo que entró y salió de cada bloque, cada intento y «ejecutar de nuevo desde el bloque que falló».
- **Borrador y versión activa**, con vuelta atrás.
- **Español e inglés**, en computadora y celular. En el celular el lienzo se convierte en una línea vertical que también se puede editar.

| Historial de una ejecución | En el celular |
| --- | --- |
| ![Pasos de una ejecución con sus datos](docs/history.png) | <img src="docs/phone.png" alt="El flujo como una línea vertical en el celular" width="260"> |

## Decisiones técnicas

- **El motor es código puro** (`src/engine`). `decide()` recibe el flujo y los pasos guardados y devuelve lo siguiente que hay que hacer. No tiene memoria ni base de datos, así que se prueba fácil y responde lo mismo después de un corte.
- **Las ejecuciones son duraderas** (`src/server/executor.ts`). Cada paso se guarda antes de empezar el siguiente, junto con su evento. Un proceso toma la ejecución por 15 segundos renovables y solo puede escribir mientras la tenga. Si el servidor se corta, otro proceso continúa donde quedó.
- **Nada se hace dos veces.** Cada documento, fila y aviso tiene una clave única formada por la ejecución y el bloque.
- **Los reintentos** esperan 1, 2 y 4 segundos, más un poco de azar, hasta 4 intentos.
- **Lo que se ve es lo que pasó.** El navegador reproduce los eventos del servidor en orden, a una velocidad que se puede seguir, y muestra el tiempo real de cada paso.
- **Pensado para el plan gratis.** Solo el horario diario corre solo; cualquier otra frecuencia lo dice y ofrece «Ejecutar ahora». La vista en vivo se cierra con la pestaña oculta y tras 4 minutos sin actividad.
- **Espacios privados.** Cada visitante tiene el suyo, sin registro. Deja de funcionar a las 24 horas, y sus datos se borran cuando se abre otro espacio o en la tarea diaria.

### Seguridad

- El bloque de API solo llega a **dos destinos**: la API de prueba propia y los tipos de cambio de Frankfurter. Se rechazan direcciones internas, redirecciones, respuestas de más de 32 KB y esperas de más de 5 segundos. Los ataques están en [`safe-fetch.test.ts`](tests/server/safe-fetch.test.ts).
- Las condiciones y transformaciones usan una lista fija de operaciones. No hay `eval` ni código del visitante.
- Un flujo no puede iniciar otro flujo.
- Todo lo que llega se valida con Zod, y cada flujo se revisa de nuevo antes de ejecutarse.
- Los webhooks tienen una dirección de 192 bits al azar, un límite de 16 KB y firma HMAC opcional.
- La cookie es `HttpOnly`, `Secure` y `SameSite`, y solo se guarda su huella. Los cambios se aceptan solo desde el mismo origen. La política de contenido usa un nonce nuevo en cada página.
- Límites por visitante: 8 flujos, 120 bloques por flujo y 60 ejecuciones por hora.

## Tecnología

Next.js (App Router), TypeScript estricto, PostgreSQL en Neon, Drizzle, Zod y React Flow con bloques, vías y línea de conexión propios. Los PDF se generan en el servidor con pdf-lib.

Las instrucciones para ejecutarlo están en el [README en inglés](README.md#run-it).

## Licencia

[MIT](LICENSE) © Juan Pablo Meza. La letra Overpass usa la [Open Font License](src/fonts/OFL.txt).
