"""Convierte un test copiado de Moodle al formato del simulador.

Uso:
    python scripts/importar_moodle.py fichero_moodle.txt carpeta_salida

Crea en la carpeta de salida dos ficheros:
    <nombre>.txt            las preguntas ya convertidas
    <nombre>.informe.txt    lo que no se ha podido convertir, para revisarlo a mano

En Moodle cada pregunta se ve así:

    Enunciado (puede ocupar varias líneas)
    Seleccione una:
    a. Primera opción
    b. Segunda opción
    La respuesta correcta es: Segunda opción

La respuesta viene como TEXTO, no como letra, así que buscamos qué opción tiene
ese texto. Si no sabemos con seguridad cuál es, la pregunta NO se convierte: se
apunta en el informe para que la mires tú.
"""
import re
import sys
from pathlib import Path

OPCION = re.compile(r"^([a-z])\.\s?(.*)$")
RESPUESTA = re.compile(r"^(?:La respuesta correcta es|Las respuestas correctas son):\s*(.*)$")
# Líneas que el simulador entendería como sintaxis suya (P:, R:, a), ---, %...)
SINTAXIS_ESPECIAL = re.compile(r"^(\s*[PRET]\s*:|\s*[A-Za-z]\)|\s*-{3,}$|\s*%|\s*@\w+|\s*```)")


def limpiar(texto):
    """Quita espacios de más para poder comparar textos."""
    return " ".join(texto.split())


def leer_preguntas(lineas):
    """Devuelve una lista de preguntas (diccionarios) tal y como están en el fichero."""
    preguntas = []
    enunciado = []
    opciones = None  # None = todavía estamos leyendo el enunciado
    i = 0
    while i < len(lineas):
        linea = lineas[i].rstrip()
        if opciones is None:
            if linea.strip() == "Seleccione una:":
                opciones = []
            else:
                enunciado.append(linea)
        else:
            m_resp = RESPUESTA.match(linea.strip())
            m_op = OPCION.match(linea.strip())
            if m_resp:
                # La respuesta puede ocupar varias líneas, pero a veces la pregunta siguiente
                # empieza justo debajo, sin línea en blanco. Por eso vamos añadiendo líneas
                # solo hasta que el texto coincida con una opción.
                textos = [limpiar(" ".join(op)) for op in opciones]
                respuesta = m_resp.group(1)
                siguientes = []
                j = i + 1
                while j < len(lineas) and lineas[j].strip():
                    siguientes.append(lineas[j].strip())
                    j += 1
                for k in range(len(siguientes) + 1):
                    candidata = " ".join([m_resp.group(1)] + siguientes[:k])
                    if limpiar(candidata) in textos:
                        respuesta = candidata
                        i += k
                        break
                else:
                    # No coincide con ninguna opción: irá al informe. Si debajo ya empieza otra
                    # pregunta (aparece "Seleccione una:"), nos quedamos solo con la primera línea
                    # para no tragarnos la pregunta siguiente.
                    if "Seleccione una:" in siguientes:
                        siguientes = []
                    respuesta = " ".join([m_resp.group(1)] + siguientes)
                    i += len(siguientes)
                while enunciado and not enunciado[0].strip():
                    enunciado.pop(0)
                while enunciado and not enunciado[-1].strip():
                    enunciado.pop()
                preguntas.append({"enunciado": enunciado, "opciones": opciones, "respuesta": respuesta})
                enunciado, opciones = [], None
            elif m_op and m_op.group(1) == chr(ord("a") + len(opciones)):
                # la letra tiene que ser la que toca (a, b, c...) para no confundirla con texto
                opciones.append([m_op.group(2)])
            elif linea.strip() and opciones:
                opciones[-1].append(linea.strip())  # la opción sigue en otra línea
        i += 1
    return preguntas


def buscar_letra(pregunta):
    """Devuelve (índice de la opción correcta, None) o (None, motivo del problema)."""
    textos = [limpiar(" ".join(op)) for op in pregunta["opciones"]]
    buscada = limpiar(pregunta["respuesta"])
    coinciden = [n for n, t in enumerate(textos) if t == buscada]
    if len(coinciden) == 1:
        return coinciden[0], None
    if not coinciden:
        return None, "la respuesta no coincide con ninguna opción"
    return None, "la respuesta coincide con varias opciones iguales"


def escribir_pregunta(pregunta, indice, nombre_fichero):
    letras = "abcdefghijklmnopqrstuvwxyz"
    lineas = ["P: " + pregunta["enunciado"][0]] + pregunta["enunciado"][1:]
    for n, op in enumerate(pregunta["opciones"]):
        lineas.append(f"{letras[n]}) {op[0]}")
        lineas.extend(op[1:])
    lineas.append(f"R: {letras[indice]}")
    lineas.append("E: Respuesta tomada de la solución del test original de Moodle.")
    lineas.append(f"Fuente: Moodle, {nombre_fichero}")
    lineas.append("Verificación: comprobada")
    lineas.append("---")
    return "\n".join(lineas)


def convertir(origen, salida):
    texto = origen.read_text(encoding="utf-8-sig")
    leidas = leer_preguntas(texto.splitlines())

    # 1) averiguar la letra de cada pregunta y quitar repetidas
    convertibles = {}   # clave (enunciado + opciones) -> (pregunta, índice)
    conflictos = set()  # mismas preguntas con soluciones distintas
    dudosas = []        # (primera línea del enunciado, motivo)
    repetidas = 0
    for p in leidas:
        if not p["enunciado"] or len(p["opciones"]) < 2:
            dudosas.append((" / ".join(p["enunciado"])[:70] or "(sin enunciado)", "faltan enunciado u opciones"))
            continue
        indice, motivo = buscar_letra(p)
        if indice is None:
            dudosas.append((p["enunciado"][0][:70], motivo))
            continue
        clave = limpiar(" ".join(p["enunciado"])) + "|" + "|".join(limpiar(" ".join(op)) for op in p["opciones"])
        if clave in convertibles:
            if convertibles[clave][1] == indice:
                repetidas += 1
            else:
                conflictos.add(clave)
        else:
            convertibles[clave] = (p, indice)

    for clave in conflictos:
        p = convertibles.pop(clave)[0]
        dudosas.append((p["enunciado"][0][:70], "aparece repetida con soluciones distintas"))

    # 2) escribir las preguntas y avisar de líneas que el simulador podría malinterpretar
    bloques = [f"@titulo: Moodle - {origen.stem}", ""]
    avisos = []
    for p, indice in convertibles.values():
        bloques.append(escribir_pregunta(p, indice, origen.name))
        texto_p = p["enunciado"][1:] + [t for op in p["opciones"] for t in op[1:]]
        if any(SINTAXIS_ESPECIAL.match(t) for t in texto_p):
            avisos.append(p["enunciado"][0][:70])

    salida.mkdir(parents=True, exist_ok=True)
    (salida / f"{origen.stem}.txt").write_text("\n".join(bloques) + "\n", encoding="utf-8")

    informe = [
        f"Fichero: {origen.name}",
        f"Preguntas leídas: {len(leidas)}",
        f"Convertidas: {len(convertibles)}",
        f"Repetidas descartadas: {repetidas}",
        f"Sin convertir (revisar a mano): {len(dudosas)}",
    ]
    informe += [f"  - {enun} -> {motivo}" for enun, motivo in dudosas]
    if avisos:
        informe.append(f"Con líneas que se parecen a la sintaxis del simulador (mirarlas en la app): {len(avisos)}")
        informe += [f"  - {enun}" for enun in avisos]
    (salida / f"{origen.stem}.informe.txt").write_text("\n".join(informe) + "\n", encoding="utf-8")
    print("\n".join(informe[:5]))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Uso: python scripts/importar_moodle.py fichero_moodle.txt carpeta_salida")
    convertir(Path(sys.argv[1]), Path(sys.argv[2]))
