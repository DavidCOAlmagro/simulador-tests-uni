# Formato de las preguntas

[Volver al README](../README.md)

## Ejemplo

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

## Todas las opciones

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
