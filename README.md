# Test tipo autoescuela

Simulador para practicar exámenes tipo test de la universidad como si fueran los
de la autoescuela. Respondes, corriges y lees por qué esa era la respuesta.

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

Una pregunta es texto normal:

```txt
P: ¿Para qué sirve el comando ls en Linux?
a) Para borrar archivos
b) Para listar los archivos de una carpeta
c) Para copiar archivos
d) Para cambiar de carpeta
R: b
E: La correcta es la b). El nombre ls viene de «list», que significa «listar».
```

También se pueden poner temas, varias respuestas correctas, código e imágenes.
Está todo en [Formato de las preguntas](docs/formato-preguntas.md).

## Cómo está hecho

```mermaid
flowchart LR
  C["Catálogo común<br/>archivos .txt"] --> W["Web<br/>JavaScript"]
  C --> D["Programa de Windows<br/>Python y tkinter"]
  T["Tus propios .txt"] --> W
  T --> D
```

- La web es estática, sin *backend*. Los fallos y los ajustes se guardan en tu navegador, y después de la primera visita funciona sin conexión.
- El programa de escritorio usa solo Python y tkinter.
- GitHub Actions pasa las pruebas y publica la web y el `.exe`.

Para ejecutarlo desde el código, montar la web en local o generar el `.exe`, mira [Usar y desarrollar el simulador](docs/uso.md).

## Créditos

- El código base lo hizo [Rodrigo Muñoz Martín](https://github.com/RodrigoMunozMartin).
- [David Calzado Olmo](https://github.com/DavidCOAlmagro) lo pulió y lo amplió,
  con ayuda de [Claude](https://claude.ai) (Anthropic).

## Licencia

[MIT](LICENSE): puedes usar, copiar y modificar el código libremente, siempre que
mantengas el aviso de copyright.
