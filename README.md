# Test tipo autoescuela

Simulador para estudiar los exámenes tipo test de la carrera como si fueran los
de la autoescuela. Respondes, corriges y lees por qué era esa la buena.

**[Probarlo en el navegador](https://davidcoalmagro.github.io/simulador-tests-uni/)** · **[Descargar para Windows](https://github.com/DavidCOAlmagro/simulador-tests-uni/releases/latest/download/TestAutoescuela-Windows.zip)**

![Pregunta corregida, con la explicación de cada opción](docs/captura-practica.png)

- **Práctica**: corriges cada pregunta al momento y ves la explicación.
- **Examen**: con tiempo límite. Se corrige todo al entregar.
- **Repaso**: solo las preguntas que has fallado.

Las preguntas son ficheros `.txt`, así que cualquiera puede añadir las suyas. La
web y el programa de Windows usan el mismo formato y el mismo catálogo.

Es un proyecto de estudiantes de la Escuela Superior de Informática (UCLM). No
es una web oficial de la escuela.

## Empezar

- **En el navegador**: abre la web, elige asignatura y pulsa «Empezar la práctica». Funciona también en el móvil.
- **En Windows**: descarga el zip, extráelo y abre `TestAutoescuela.exe`. No se instala nada. La primera vez Windows avisa de «editor desconocido»: pulsa **Más información** y **Ejecutar de todos modos**.
- **Con tus preguntas**: el botón **Añadir test** carga un `.txt` tuyo. Para compartirlo con los demás, súbelo al [catálogo común](https://github.com/DavidCOAlmagro/simulador-tests-catalogo).

## Escribir preguntas

Ejemplo de un `.txt` que puedes copiar:

```txt
@titulo: Práctica de ejemplo
@preguntas: 1
T: Tema 1 - Linux básico
P: ¿Para qué sirve el comando ls en Linux?
a) Para borrar archivos
b) Para listar los archivos de una carpeta
c) Para copiar archivos
d) Para cambiar de carpeta
R: b
E: La correcta es la b). El nombre ls viene de «list», que en inglés significa «listar». Este comando enseña por pantalla los archivos y carpetas que hay dentro de la carpeta en la que estás.
a) Incorrecta. Para borrar archivos se usa otro comando, rm (de «remove», quitar). ls solo enseña lo que hay, nunca borra nada.
c) Incorrecta. Para copiar se usa cp (de «copy», copiar). ls no crea copias de nada.
d) Incorrecta. Para moverte a otra carpeta se usa cd (de «change directory»). ls te enseña dónde estás, pero no te mueve.
Fuente: Ejemplo de formato.
Verificación: sin revisar
```

**Cómo escribir la explicación (`E:`)**: primero di cuál es la correcta y por qué, con palabras sencillas, como si se lo contaras a alguien que no sabe del tema. Después, una línea por cada opción mala (`a) Incorrecta. …`) explicando por qué no es la buena. Si usas un término técnico, explica qué significa. Mejor larga y clara que corta y críptica: quien falle tiene que aprender algo, no solo ver «era la b». Usa las letras tal como salen en el enunciado; la app las reajusta sola cuando baraja las opciones.

## Ejecutarlo desde el código

En Windows basta con tener Python 3.10 o superior de python.org y hacer doble
clic en `lanzar.bat`. En Linux y Mac:

```sh
./lanzar.sh                    # abre la app con la última asignatura usada
./lanzar.sh otro_banco.txt     # además carga ese fichero
./lanzar.sh --zoom 1.3         # letra más grande
./lanzar.sh --check            # valida los .txt de todas las asignaturas sin abrir ventana
```

Hace falta Python con tkinter. `lanzar.sh` usa el venv de la carpeta (`.venv`) si
existe; si no, el entorno `ice` de micromamba o el `python3` del sistema. Para que las fuentes se vean suavizadas, el Tk del
entorno debe ser la compilación con Xft:

```sh
micromamba install -n ice -c conda-forge 'tk=8.6.13=xft*'
```

Hay tema claro y oscuro (botón arriba a la derecha en la pantalla de inicio);
la preferencia se guarda en `ajustes.json`.

## Cursos y asignaturas

Cada banco vive en `preguntas/<curso>/<asignatura>/<banco>.txt`, por ejemplo
`preguntas/3.º/Sistemas Distribuidos/ssdd_p1.txt`. En la pantalla de inicio se
elige primero el curso y después la asignatura; «Nueva asignatura…» crea la
carpeta dentro del curso actual, y «Añadir fichero…» copia el `.txt` a la
asignatura actual para que se cargue siempre con ella.

La carpeta `preguntas/2.º/` está en `.gitignore`: esos bancos se quedan en tu
ordenador y no se suben con este repositorio. En el navegador se pueden cargar
con «Añadir test». La estructura antigua
`preguntas/<asignatura>/*.txt` se sigue leyendo como curso «Sin curso».

Los fallos se guardan por asignatura en `fallos/<asignatura>/` y valen para
cualquier curso:

- `fallos.json`: las preguntas pendientes de repasar (salen al acertarlas).
- `historial_fallos.json`: todo lo que has fallado alguna vez; no se borra.

## Modos

- **Práctica**: corriges cada pregunta al momento y ves la explicación. Con
  «← Anterior», las flechas o la cuadrícula puedes volver a las ya corregidas.
- **Examen**: tiempo límite y cuadrícula de preguntas para saltar entre ellas.
  Se corrige todo al entregar (o al acabarse el tiempo).
- **Repaso de fallos**: como práctica, pero solo con las preguntas que has
  fallado o dejado en blanco en la asignatura elegida. Cada pregunta sale de
  la lista cuando la aciertas.

Nota = (aciertos − fallos / N) / preguntas × 10, donde N es la penalización
(cada N fallos restan un acierto). Las preguntas en blanco no restan. Una
pregunta de respuesta múltiple solo cuenta como acierto si marcas exactamente
las opciones correctas.

Teclas: `a`–`h` o `1`–`9` eligen opción, `Enter` corrige o avanza, `←`/`→`
navegan entre preguntas (también en práctica, para repasar las ya corregidas), `Supr` borra la respuesta y `Ctrl+C` (o el botón «Copiar
pregunta») copia la pregunta con sus opciones, y también la solución y la
explicación si ya está corregida.

## Catálogo común, web y ejecutable

En Inicio, **Añadir test** abre el selector de .txt. En la web, el archivo se valida e importa al elegirlo.

En **Actualizar preguntas**, pega la dirección HTTPS del archivo catalogo.json
y pulsa **Buscar actualizaciones**. El escritorio guarda la descarga en una
carpeta propia. La web la guarda en el navegador. Si falla la red o el catálogo
no pasa la validación, puedes seguir usando los bancos que tenías. Los .txt que
importes quedan disponibles por separado.

### Probar la web

Para una vista privada con todos tus bancos, incluidos los de 2.º:

```sh
npm ci --omit=optional --ignore-scripts
python scripts/preparar_web.py "C:\Users\tu_usuario\AppData\Local\TestAutoescuela\web-local" --local
python -m http.server 8765 --bind 127.0.0.1 --directory "C:\Users\tu_usuario\AppData\Local\TestAutoescuela\web-local"
```

Abre [el simulador local](http://127.0.0.1:8765/). Para preparar los archivos de
GitHub Pages solo con los bancos versionados, usa
`npm ci --omit=optional --ignore-scripts` y luego `python scripts/preparar_web.py dist/web`. Esa compilación no incluye
`preguntas/2.º/`. La web estática guarda sus propios fallos
y ajustes en el navegador. Después de la primera carga, se puede abrir sin
conexión desde el mismo navegador. Una vez publicada, **Compartir app** envía o
copia el enlace. El catálogo común se puede actualizar desde el mismo sitio.

### Preparar el catálogo y el ejecutable

- python scripts/preparar_catalogo.py <carpeta-vacía> prepara la carpeta del
  catálogo común, con los bancos versionados, las instrucciones de contribución
  y la validación de PR. El archivo a servir es catalogo.json.
- En Windows, instala PyInstaller en tu entorno de compilación y ejecuta
  python scripts/empaquetar_windows.py. El archivo resultante está en dist/.
  Para usarlo basta el .exe. Sus datos se guardan en %LOCALAPPDATA%/TestAutoescuela.
  Si ya usabas el script, puedes copiar fallos/, ajustes.json y tus bancos
  propios a esa carpeta para seguir usando esos datos.
- La variable de repositorio CATALOGO_URL sirve para dejar preconfigurada la
  dirección en ambos artefactos. Los flujos de GitHub Actions preparan la
  web en GitHub Pages y el ejecutable para Releases.

## Formato de los .txt

```
% comentario (líneas que empiezan por %)
@titulo: Teoría SSDD - Prueba 1      ← opcionales, al principio del fichero
@tiempo: 30                          ← minutos que se proponen para el examen
@penalizacion: 3                     ← cada 3 fallos restan 1
@preguntas: 15                       ← número de preguntas que se propone
@reparto: Tema 1=4; Tema 2=4; Tema 3=5   ← opcional: cuántas preguntas de cada tema
                                        (por el inicio del nombre del tema)

T: Tema 3 - Invocación remota         ← tema (opcional). Vale para esta pregunta
                                        y las siguientes, hasta el próximo T:
P: Texto de la pregunta.
Puede ocupar varias líneas.
a) Primera opción
b) Segunda opción
   (una opción también puede ocupar varias líneas)
c) Tercera opción
R: b                                  ← en respuesta múltiple: R: a, c
E: Explicación. Puede ocupar
varias líneas, hasta la siguiente P: o ---
---
P: Siguiente pregunta...
```

- `---` separa preguntas. Es opcional, porque una nueva `P:` ya empieza otra
  pregunta, pero ayuda a leer el fichero.
- Para código, ponlo entre líneas con ```` ``` ````: se verá en letra
  monoespaciada y dentro no se interpreta nada (ni `%`, ni `a)`, ni `---`).
  `` `así` `` marca código dentro de una línea.
- Para poner una imagen (PNG o GIF), escribe en una línea aparte
  `![descripción](img/figura.png)`, en el enunciado o en la explicación. La ruta es
  relativa al .txt. La descripción no se ve en pantalla, pero se copia con «Copiar
  pregunta», así que conviene que cuente lo que sale en la figura.
- Las letras pueden ir en mayúscula o minúscula: `A)` o `a)`.
- Si alguna opción hace referencia a otras («todas las anteriores», «a y b»…),
  las opciones de esa pregunta no se barajan.
- Las preguntas mal escritas se saltan y aparecen como avisos, con el fichero
  y la línea, en el botón «Ver avisos» o con `--check`.

## Créditos

- El código base lo hizo [Rodrigo Muñoz Martín](https://github.com/RodrigoMunozMartin).
- [David Calzado Olmo](https://github.com/DavidCOAlmagro) lo pulió y lo amplió,
  con ayuda de [Claude](https://claude.ai) (Anthropic).

## Licencia

[MIT](LICENSE): puedes usar, copiar y modificar el código libremente, siempre que
mantengas el aviso de copyright.

