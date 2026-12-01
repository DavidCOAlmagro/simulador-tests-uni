# Bocetos del simulador

Cada imagen muestra la misma pantalla en ordenador (1080 × 790) y móvil (390 × 844).

| Pantalla | Claro | Oscuro |
| --- | --- | --- |
| Inicio | [Ver boceto](inicio-claro.png) | [Ver boceto](inicio-oscuro.png) |
| Pregunta | [Ver boceto](pregunta-claro.png) | [Ver boceto](pregunta-oscuro.png) |
| Resultados | [Ver boceto](resultados-claro.png) | [Ver boceto](resultados-oscuro.png) |
| Actualizar preguntas · Sin conexión | [Ver boceto](actualizar-claro.png) | [Ver boceto](actualizar-oscuro.png) |
| Actualizar preguntas · Descarga disponible | [Ver boceto](actualizar-disponible-claro.png) | [Ver boceto](actualizar-disponible-oscuro.png) |

## Comportamiento propuesto

- **Inicio.** La [última imagen enviada](foto-portada.png) queda fija como portada y acompaña a «Prepara tu test» en ambos tamaños. Con bancos disponibles, elegir por defecto una asignatura con preguntas, seleccionar sus bancos y ofrecer «Empezar la práctica» en el primer vistazo. Guardar la elección para la siguiente visita. Los temas, cantidad, tiempo, penalización y orden quedan en «Ajustes del test». Con la asignatura vacía, ofrecer «Añadir preguntas» o cambiar de asignatura. Con repaso vacío, mostrar «Todavía no tienes fallos para repasar» y volver a práctica con un botón.
- **Pregunta.** En práctica, la selección se distingue del resultado de la corrección. «Ver respuesta» muestra «Correcta», «Incorrecta» o «En blanco» con la solución y su explicación, y cambia la acción a «Siguiente». En examen, se muestran el tiempo y las preguntas respondidas, se puede cambiar de respuesta y se corrige al entregar. Antes de entregar voluntariamente se indica cuántas quedan en blanco. La cuadrícula se abre con «Ver preguntas» en móvil. El texto, las imágenes y el código largos pueden desplazarse sin tapar la navegación.
- **Resultados.** Mostrar una foto grande del grupo debajo de los botones en la edición para compañeros. Elegir la foto al terminar según la nota final. De 8 a 10 se alternan la primera y la quinta. Por debajo de 3 se muestra la tercera. De 3 a menos de 8 se alternan la segunda y la cuarta. Mantener la misma foto al revisar ese resultado. Los umbrales de 8 y 3 son una propuesta de los bocetos. Las vistas previas con fotos y sus archivos se guardan en la carpeta local de bocetos. Mostrar nota, tiempo, aciertos, fallos y preguntas en blanco. Si se aplicó una penalización, mostrarla. «Practicar fallos y en blanco» inicia una práctica con esas preguntas. Si se acertó todo, la acción principal es «Volver al inicio». En móvil, el detalle de las preguntas y el desglose por temas se recorren al bajar.
- **Actualizar preguntas.** Diferenciar «Consultando el catálogo…», «Descargando el banco…», «Tus bancos están al día» y «Sin conexión». Permitir reintentar o importar un .txt local durante un fallo de red. Si el archivo no contiene preguntas válidas, mostrar el motivo y permitir elegir otro. Validar antes de incorporar cambios para que una descarga incompleta deje disponible el banco anterior. El catálogo y sus cifras en el boceto son ilustrativos.
- **Identidad y accesibilidad.** La web y el ejecutable comparten nombre, textos, orden de acciones, temas y el [icono](icono-propuesto.png) derivado de la portada. Usar controles táctiles de al menos 44 × 44, foco visible, contraste suficiente y texto para los estados de corrección y descarga. Tab y Mayús+Tab recorren controles, Intro y Espacio los activan según su función y Escape cierra diálogos devolviendo el foco. Se conservan los atajos del test y se comprueba que escribir en un campo no los activa. Revisar la interfaz real con teclado y capturas en ambos temas, varios anchos y texto ampliado.

Bocetos estáticos de referencia. Los resultados implementados sitúan la foto grande debajo de los botones. La web y el ejecutable usarán sus controles nativos, con HTML, CSS y JavaScript sin frameworks en la web y Tkinter sin dependencias nuevas en escritorio.
