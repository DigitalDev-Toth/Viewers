# @ohif/extension-toth-ia

«Medir IA»: un botón (y `Mayús + M`) que deja medido el índice acetabular de
una RX de pelvis pediátrica, como dos ángulos Cobb editables que el radiólogo
revisa y corrige. Si mueve un punto, el ángulo se recalcula solo. En una
telerradiografía de EEII (una placa al menos 1,8 veces más alta que ancha) el
mismo botón mide la pierna o, si la placa es una columna completa de frente,
el ángulo de Cobb: ver «Pierna completa» y «Columna completa» más abajo. En un
estudio de densitometría ósea no mide: arma el borrador del informe (ver
«Densitometría»). En una mamografía, densidad y hallazgos (ver «Mamografía»).
En una radiografía de carpo y mano, el pre-informe de edad ósea (ver «Edad
ósea»). En una resonancia, la volumetría cerebral de la T1 3D (ver «Volumetría
cerebral»).

## Cómo funciona

```
navegador ──/api/ia/caderas?client&studyUID&seriesUID&objectUID&filas&columnas&fotometria──▶ servidor del visor
servidor del visor ──/wado (JPEG, ≤1.536 columnas)──▶ relay ──▶ dicom-index del centro
servidor del visor ──POST JPEG──▶ ia-caderas (Supermicro, iaTunning/scripts/servicio_caderas.py)
                   ◀── 4 puntos en píxeles del DICOM, o 422 «no es una pelvis AP»
```

- El navegador no manda la imagen ni conoce el servicio: pide la medición al
  lado de `/wado` (la URL sale del `imageId` del manifiesto) y el servidor del
  visor (`toth/ia-caderas.mjs`) hace el resto. La ruta pasa por la misma
  compuerta que las imágenes (`toth/api-gate.mjs`): un enlace sólo mide su
  estudio, una sesión sólo su centro.
- El servicio recibe el JPEG que entrega dicom-index, igual que las RX con que
  se entrenó el modelo, e invierte las MONOCHROME1 que el WADO de un nodo
  antiguo entrega en negativo. No guarda la imagen ni datos del paciente: con
  la RX recibe el centro y los UIDs de la imagen (`urlServicio`) y anota cada
  medición, aceptada o rechazada, para volver a pedirla al entrenar
  (`iaTunning/scripts/registro_mediciones.py`). Ese registro se queda en el
  Supermicro, como las correcciones.
- Si no es una pelvis AP, no dibuja: el servicio rechaza (422) cuando los mapas
  del modelo no se concentran en un punto o la geometría no calza. En 200 RX
  públicas rechazó 1; en recortes que imitan una placa equivocada (sólo
  fémures, media pelvis, rotada) rechazó casi todos. El radiólogo ve el motivo.
- Cada cadera es una herramienta **Cobb** (desde noviembre de 2026; antes,
  Ángulo de 3 puntos), dibujada como a mano (`cobbCaderas` en `medicion.ts`):
  - **Hilgenreiner**: una sola línea por los dos cartílagos trirradiados,
    prolongada hacia afuera de cada uno dos veces el largo de su techo. Cada
    Cobb lleva su copia y `hilgenreiner.ts` las mueve juntas: si el radiólogo
    corrige la línea, cambian los dos ángulos (y se guardan las dos
    correcciones).
  - **Techo**: del cartílago al borde acetabular. No comparte vértice con
    Hilgenreiner: el cartílago queda sobre ella, entre sus extremos, y cada
    punto se toma por separado.
  - El valor es exactamente el índice del modelo: Cobb junta las líneas por
    su par de extremos más cercanos, que es el de Hilgenreiner de ese lado con
    el borde del techo (las dos hacia afuera). Si Hilgenreiner terminara en
    los cartílagos, el par sería el cartílago y mostraría 180° menos el índice.
    Con la prolongación de dos techos eso sólo pasa si el radiólogo la acorta a
    menos de medio techo (un techo, con 60°). Lo comprueba `cobb.test.ts`
    contra el `_calculateCachedStats` de CobbAngleTool 5.6.12.
  - El texto va junto a cada cartílago (`textosCaderas`): sin eso Cobb lo
    pone en su punto de más a la derecha, el mismo extremo de Hilgenreiner
    para las dos caderas.
- Las etiquetas dicen de qué cadera del paciente es cada ángulo, leyendo
  `PatientOrientation` del archivo (en una AP habitual, `L\F`: la izquierda de
  la imagen es la cadera derecha). Desde Cornerstone 5 el archivo ya no
  queda en la caché del cargador sino «naturalizado» en los metadatos:
  `orientacion()` busca en los dos lados. Entre la subida a Cornerstone 5 y el
  2026-11-19 sólo miraba la caché, así que no encontraba el dato y las
  etiquetas de caderas y pierna suponían siempre la placa habitual, también
  en las volteadas (`R\F`). toth-overlay lee esa misma caché: conviene
  revisarlo.
- El ángulo es el de las líneas dibujadas, sin la calibración por centro: en
  csf da en promedio ~1,9° más que los informes (los radiólogos ponen el borde
  del techo en otro lugar). Las mediciones viven en la sesión, como las
  manuales: el data source `dicomjson` es de sólo lectura.
- Volver a apretar el botón sobre la misma imagen reemplaza los ángulos de la
  IA, no los suma; también los de Ángulo que hayan quedado de antes.

## Correcciones del radiólogo

Lo que el radiólogo corrige es lo que más sirve para entrenar: puntos de
experto sobre imágenes del centro. `src/correcciones.ts` las manda solas:

```
navegador ──POST /api/ia/caderas/correccion?<query de la medición>  {anotacion, cadera, mitad, modelo, puntos_ia, puntos}──▶ servidor del visor
servidor del visor ──POST JSON a la misma ruta /ia/caderas──▶ ia-caderas, que lo anota en el Supermicro
```

- Se guardan en la forma de siempre: los tres puntos [lateral sobre
  Hilgenreiner, cartílago, techo], con el índice en el del medio. El Cobb se
  convierte en el navegador (`tresDesdeCobb`): cartílago y techo son los
  extremos del techo, y el punto lateral queda en la dirección de Hilgenreiner
  que da el mismo ángulo que mostraba Cobb, a la distancia que le dio la IA.
  Así el servidor del visor y el servicio no cambiaron, y las filas viejas
  (de Ángulo) y las nuevas se leen igual. Lo único que no pasa es dónde quedó
  Hilgenreiner si se la corrió en paralelo, que no cambia el índice.
- Cornerstone avisa en cada paso del arrastre, así que cada ángulo se manda
  2 s después de su último movimiento (o al cerrar o cambiar de estudio, con
  `keepalive`), y sólo si algún punto se movió más de medio píxel desde lo
  último enviado. Deshacer también cuenta.
- El servicio anota cada envío; al entrenar vale el último de cada imagen y
  cadera (`iaTunning/scripts/correcciones_caderas.py`). Si el radiólogo lo
  devuelve a donde lo puso la IA, queda como confirmado.
- Sólo los ángulos que creó el botón: de uno dibujado a mano no se sabe qué
  mide. Borrar no se anota, porque cerrar el estudio también borra.
- Van los UID de la imagen (para volver a pedirla al entrenar), el centro y
  los puntos; nunca datos del paciente. Quedan en el Supermicro
  (`/mnt/data/ia/datasets/caderas-correcciones`). No se sabe qué radiólogo
  corrigió: el enlace no lo dice.
- El relay sólo tunela `/ia/caderas`, así que la corrección va por ahí mismo
  y el servicio la distingue por el content-type: no hizo falta tocar el relay.
- Si el envío falla, no se avisa al radiólogo: se reintenta con el próximo
  movimiento.

## Pierna completa

```
navegador ──/api/ia/pierna?<query de caderas>&mm=<PixelSpacing>──▶ servidor del visor (toth/ia-pierna.mjs)
servidor del visor ──/wado (JPEG, ≤2.048 columnas; 1.536 si pasa de 3 MB)──▶ relay ──▶ dicom-index
servidor del visor ──POST JPEG──▶ ia-pierna (Supermicro, iaTunning/scripts/servicio_pierna.py)
                   ◀── por pierna: 4 ángulos (3 puntos) y 2 largos (2 puntos), o el motivo para no medirla;
                       con las dos piernas, 2 desniveles (un punto por pierna)
```

- `medirIA` elige: si la imagen es alta (`esTelerradiografia`), `medirAlta`
  (columna o pierna: ver «Columna completa»); si no, `medirIndiceAcetabular`.
  Los comandos siguen existiendo sueltos.
- Por pierna deja cuatro herramientas **Ángulo** y dos **Longitud**,
  rotuladas con la pierna del paciente (`PatientOrientation`, como las
  caderas):
  - **eje** = [cadera, rodilla, tobillo]. En la imagen se lee como lo informa
    el radiólogo: «Eje 3,0° varo» (180° menos el ángulo en la rodilla, varo si
    la rodilla queda por fuera de la línea cadera-tobillo). El panel de
    mediciones muestra el ángulo crudo (177°).
  - **mLDFA** y **MPTA**, con el vértice en el cruce de la línea articular del
    fémur (cóndilos) o de la tibia (platillo) con su eje mecánico: Ángulo
    muestra el valor exacto. Normal: 85–90°.
  - **eje anatómico** = [diáfisis del fémur a la altura de la cabeza, cruce
    con el eje de la tibia, tobillo], escrito como el mecánico («Eje
    anatómico 5,2° valgo»). La diáfisis la busca el servicio en la imagen
    (bordes de la cortical entre el 30 y el 80 % del fémur); la tibia va por
    su eje mecánico (rodilla → tobillo), como el FTA de BMPLE.
  - **fémur** (borde superior de la cabeza → medio de los cóndilos) y
    **tibia** (medio del platillo → centro del tobillo), con Longitud: «Fémur
    424 mm». El borde superior de la cabeza se estima a 5,5 % del largo
    cabeza → rodilla sobre su centro.
  - El texto lo pone `pierna.ts` (`textoPierna`) envolviendo el
    `getTextLines` de Ángulo y de Longitud en cada grupo; lo hecho a mano no
    cambia. Si el radiólogo mueve un punto, el texto se recalcula. Los mm son
    los que calibró Longitud (`cachedStats`), los mismos que mide a mano; sin
    el sufijo de calibración («mm Unknown»).
  - Cada medida se corrige por separado: mover la rodilla del eje no mueve
    el vértice del mLDFA.
- Con las dos piernas medidas, dos **desniveles**: una Longitud entre los
  bordes superiores de las cabezas femorales y otra entre los medios de los
  platillos tibiales. El texto es la diferencia de altura en la imagen y la
  pierna más alta, como lo informa csf: «Desnivel de cabezas femorales:
  derecha 4 mm más alta». Con los pies en el suelo, el de las cabezas es la
  diferencia de largo total y el de las tibias, la de la tibia (más el pie).
  Como con el eje, el panel de mediciones muestra el valor crudo de la
  herramienta: el largo de la línea entre las dos piernas, no el desnivel.
- Los recuadros de las medidas nuevas van donde no se encimen con los del eje
  y la rodilla (`dondeTexto`): los largos y el anatómico hacia afuera de cada
  pierna, los desniveles en la pelvis (bajo las cabezas) y bajo las rodillas.
- El servicio mide cada pierna por separado y no dibuja la que no ve con
  claridad (rodilla o tobillo poco nítidos, prótesis, una sola pierna) o cuya
  geometría no calza; el aviso dice cuál faltó y por qué. Si no ve ninguna,
  responde 422 y no dibuja nada.
- Validación del modelo (v3, iaTunning/investigacion-pierna-completa.md): eje
  a 0,77° del informe de csf en placas que no entrenaron; en las placas de
  prueba de BMPLE, mLDFA a 0,36° y MPTA a 0,67° del traumatólogo.
- Las correcciones van como las de caderas, con `{pierna, mitad, medida}` en
  vez de `{cadera, mitad}`, a `/api/ia/pierna/correccion`; el servicio las anota
  en `/mnt/data/ia/datasets/pierna-correcciones` del Supermicro. Los largos y
  desniveles mandan 2 puntos; un desnivel va con pierna y mitad `ambas`.

## Columna completa

```
navegador ──/api/ia/columna?<query de la pierna>──▶ servidor del visor (toth/ia-columna.mjs)
navegador ──/api/ia/pierna?…  (a la vez)
servidor del visor ──/wado (JPEG, como el de la pierna)──▶ relay ──▶ dicom-index
servidor del visor ──POST JPEG──▶ ia-columna (iaTunning/scripts/servicio_columna.py; en producción, en el Mac)
                   ◀── las vértebras que ve (4 esquinas cada una), cuál toma como L5 y, por curva,
                       las dos líneas de Cobb; o 422 si no ve doce o más vértebras en fila
```

- **Columna o pierna** no se puede saber sin mirar la imagen: tienen la misma
  forma y en csf muchas piernas vienen rotuladas con el protocolo de columna.
  `medirAlta` (medirColumna.ts) pide las dos mediciones a la vez y manda la
  columna: si el modelo de vértebras responde, se dibuja la columna; si no, la
  pierna que ya venía en camino, como siempre. Si ninguna de las dos, el aviso
  dice los dos motivos.
- Por curva, una herramienta **Cobb**: la línea de arriba va sobre el platillo
  superior de la vértebra límite superior y la de abajo sobre el inferior de
  la límite inferior. La principal siempre; las compensatorias de arriba y de
  abajo sólo desde 10°. Las dos líneas llegan a los mismos bordes verticales,
  así Cobb junta siempre los extremos del mismo lado y escribe el ángulo
  agudo (`columna.test.ts` lo comprueba contra el `_calculateCachedStats`
  real).
- El texto de cada Cobb lo arma `textoCobb` en cada dibujo, así que sigue a
  las líneas si el radiólogo las mueve: «Cobb 24°», entre qué vértebras va
  («T7–L4», las más cercanas al medio de cada línea) y la convexidad. El lado
  es el del paciente si el archivo trae `PatientOrientation`; si no, «a la
  derecha de la imagen». En caderas y pierna, sin el dato se supone la placa
  habitual.
- **Las vértebras** se dibujan tenues con su nombre (`vertebras.ts`): no son
  mediciones (llenarían el panel), sino una herramienta sólo de
  visualización, `TothVertebras`, que se agrega a los grupos al medir. Las
  punteadas son las que el modelo ve pero no usa para medir (cervicales
  arriba; lumbares bajas o sacro abajo).
- **L5 la marca el radiólogo**: el modelo no mira la pelvis y propone como L5
  la última de su fila, que no es fiable. Una flecha «L5 (IA)» (herramienta
  Flecha) apunta a esa vértebra; al arrastrarla, la vértebra bajo su punta
  pasa a ser L5 y todos los nombres, y el texto de cada Cobb, cambian con
  ella (`indiceL5`; más abajo de la última vértebra vista cuenta los lugares
  que faltan). El ángulo no depende de los nombres. Borrar la flecha oculta
  los contornos y los nombres.
- Las correcciones van como las demás, a `/api/ia/columna/correccion`:
  `{medida: 'cobb', curva}` con los 4 puntos de las dos líneas, o
  `{medida: 'l5'}` con la punta y la cola de la flecha. El servicio las anota
  en `columna-correcciones` (en el Mac mientras atienda él; pasan al
  Supermicro al devolver).
- El modelo es el público de Yi 2020 (pesos de AASCE, sin licencia declarada:
  ayuda gratuita, no un producto). Contra los informes de csf (399 placas con
  las 17 vértebras): mediana de la diferencia 3,5°, 70 % a ≤5°; en curvas de
  20° o más se queda corto unos 4°. Detalle en
  iaTunning/docs/columna-completa-investigacion.md.
- En producción la columna viaja por `/ia/pierna` del relay con `ia=columna`
  (ver `toth/cloudbuild.yaml`): el relay desplegado aún no tiene `/ia/columna`.

## Densitometría (DXA)

```
navegador ──/api/ia/dxa?client&studyUID&partes=<tipo>:<serie>:<objeto>,…[&sexo]──▶ servidor del visor (toth/ia-dxa.mjs)
servidor del visor ──/wado de cada parte (JPEG a tamaño completo, o el objeto DICOM)──▶ relay ──▶ dicom-index
servidor del visor ──POST con todas las partes juntas──▶ ia-dxa (iaTunning/scripts/servicio_dxa.py, sólo CPU)
                   ◀── el borrador (texto y HTML con tablas), las notas para el radiólogo y, si no hay
                       borrador, los motivos; o 422 si el estudio no trae nada de densitometría
```

- Aquí no hay modelo que mire imágenes ni modelo de lenguaje: el servicio lee
  lo que mandó el densitómetro, aplica en código las reglas de ISCD 2023 y los
  criterios del centro, y redacta con una plantilla fija. Las cifras son las
  del equipo. Es un **borrador**: el radiólogo revisa las imágenes, corrige y
  firma. Detalle y validación en iaTunning/docs/densitometria/investigacion.md.
- `medirIA` mira primero el **estudio** del cuadro activo, no la imagen
  (`instanciasDelEstudioActivo`): si es una densitometría (`esDensitometria`:
  modalidad BMD, o el estudio o alguna serie rotulados «bmd», «DXA…» o
  «densitometría»), va a `informarDxa`. Así funciona también con un PDF o con
  una imagen chica del barrido abierta. Las series cuentan porque en Radymed el
  índice trae a veces «NA» como descripción del estudio (2026-11-23), y el GE
  Lunar llama a sus series «Informes DXA» e «Imágenes DXA».
- **Qué se lee** depende del equipo (`partesDxa`):
  - *csf* guarda la página de resultados como capturas secundarias: van como
    `jpeg` y el servicio las lee con OCR local. El JPEG es el de /wado a tamaño
    completo (calidad 85); con él el lector da lo mismo que con el DICOM.
  - *Radymed* (GE Lunar) manda informes estructurados (DICOM SR) y las páginas
    en PDF: van los SR (`dicom`) y no hay OCR. La marca, el modelo y la
    versión del equipo salen de su cabecera. Trae un SR por barrido (columna,
    caderas) y otro con su FRAX, que el borrador aún no usa (queda en una nota).
- Todas las partes viajan en **una** petición (el borrador necesita columna y
  caderas a la vez) y en un solo parámetro, porque la compuerta de /api rechaza
  las claves repetidas. Por el túnel del relay caben 3 MB; un estudio de csf
  pesa 0,7–1,5 MB. Cada SR del GE Lunar pesa 1,17 MB, casi todo el bloque
  privado `GEMS_LUNAR_RAW` (7003,1002) con los datos crudos del barrido: el
  servidor del visor quita los elementos privados de más de 64 kB antes de
  mandarlo y el SR queda en 4–11 kB (`sinDatosCrudos` en `toth/ia-dxa.mjs`).
- El resultado se muestra en un cuadro que flota a la derecha y se puede
  arrastrar (`CuadroBorradorDxa`), para leerlo junto a las páginas. Desde el
  servicio versión 3 (criterios de Emilio del 2026-11-23) trae:
  - **Datos** que el preinforme da por sabidos (sexo, edad, estado
    menopáusico, puntaje para el diagnóstico, región de columna, equipo, FRAX)
    con su estado: confirmado, inferido, faltante o contradictorio.
  - **Alertas** fuera del informe, agrupadas: datos contradictorios,
    faltantes, inferidos (provisionales), que requieren validación médica, y
    notas. Las que pueden cambiar el diagnóstico o dejan un «[COMPLETAR]» en el
    texto **impiden darlo por definitivo**: cada una tiene una casilla y
    «Copiar informe» queda bloqueado hasta marcarlas todas.
  - «Copiar informe» deja el texto en el portapapeles con sus tablas (HTML) y
    como texto, para pegarlo en el RIS. El HTML sólo va al portapapeles: en el
    visor se muestra el texto. Con un servicio anterior (solo `notas`) el
    cuadro las muestra como notas, sin casillas.
- Si al estudio le faltan datos, el preinforme se genera igual con lo que haya
  (una sola región, antebrazo por completar…). No hay borrador cuando lo leído
  se contradice o no se lee, sin sexo o edad, en menores de 20 años o sin
  ninguna región válida: el cuadro dice los motivos y lo resuelve una persona.
- No hay correcciones que mandar: el informe se edita en el RIS. El servicio
  anota de cada pedido el centro, el estudio y el estado, sin cifras ni texto.

## Mamografía

```
navegador ──/api/ia/mama?client&studyUID&vistas=<vista>:<serie>:<objeto>:<columnas>,…
            [&previaUID&previa=<vista>:<serie>:<objeto>:<columnas>,…]──▶ servidor del visor (toth/ia-mama.mjs)
servidor del visor ──/wado de cada vista (JPEG a 1.536 columnas como mucho)──▶ relay ──▶ dicom-index
servidor del visor ──POST con todas las vistas juntas──▶ ia-mama (iaTunning/scripts/servicio_mama.py, GPU)
                   ◀── densidad A–D (y la de la previa), hallazgos por vista con su posición y nivel, y cuáles
                       son nuevos respecto de la previa; o 422 si no llegó ninguna vista legible
```

- `medirIA` mira el **estudio** del cuadro activo: si es MG y trae al menos una
  proyección reconocible (`esMamografia`), va a `medirMama`. La proyección de
  cada serie (`vistaDe`) se lee como en el protocolo de mamografía de toth-hps
  (`mammoView`): ImageLaterality y ViewCodeSequence/ViewPosition si vienen, y
  si no la descripción: «R CC», «CC-D», «mlo-i» y las pegadas de algunos Agfa
  de csf («ccd», «mloi»). En los Agfa ViewPosition dice RL/LL y no sirve.
- Se manda la **primera imagen de cada proyección** (como al entrenar) y, si el
  visor tiene abierta una mamografía anterior del mismo paciente (`previaDe`:
  mismo PatientID, fecha anterior; la más reciente), también la de la previa.
  En el puesto, el RIS ya cuelga la previa para la etapa «CC actual / previa».
- **La previa es otro estudio**: la compuerta (`toth/api-gate.mjs`,
  `otrosEstudios`) compara `previaUID` contra el token igual que `studyUID`.
  Con el token de sesión del puesto pasa (autoriza todo el centro); con un
  enlace para compartir (un solo estudio) no: se responde 403.
- El JPEG va a 1.536 columnas, la escala con que se entrenaron y evaluaron los
  modelos, y nunca más grande que el original. Las 8 vistas de csf pesan ~1,3
  MB (el túnel admite 3 MB); si con la previa no cabe, va sin ella y el cuadro
  lo dice (`previaOmitida`).
- **Qué se dibuja** (como marcan Transpara e iCAD): un círculo
  editable (Círculo de Cornerstone) alrededor de cada hallazgo de las vistas que
  están en pantalla, del tamaño de la mancha del detector a media altura entre
  el umbral y el pico (5 a 20 mm, `r` del servicio). Su texto va **fuera de la
  mama**, en el fondo, a la altura del hallazgo, unido al círculo por la línea
  punteada de Cornerstone: el servicio dice dónde termina la mama en esa fila
  (`borde`) y de qué lado está el fondo (`fondo`), y `cajaTexto` lo ubica en la
  pantalla tal como se ve (zoom y volteo del cuadro), sin pisar otro texto ni
  salirse de la imagen. Dos líneas: «IA · masa», «IA · calcificaciones» o
  «IA · nuevo», más «(alta)» si el puntaje lo alcanzan pocas BI-RADS 1, y
  debajo «nueva vs. previa 10/11/2025» (la fecha de la previa con que se
  comparó) si coincide con lo nuevo. Círculo escribe ese texto en vez del área
  y la media (su getTextLines se envuelve solo para estas anotaciones). Volver a
  apretar el botón las reemplaza (también las flechas de la primera versión).
  Una vista que no está en pantalla (etapa 1×2) no se dibuja: el cuadro lo
  dice. Con un servicio anterior, sin `r` ni `borde`, el círculo es de 8 mm y
  el texto queda donde lo pone Cornerstone.
- **El cuadro** (`CuadroMama`, a la derecha, arrastrable): arriba, con qué
  mamografía se comparó («Comparada con la mamografía del 10/11/2025»); la
  densidad BI-RADS con su probabilidad y la de la previa (con su fecha), una
  tabla por vista (masa, calcificaciones, nuevo) y la nota de que es apoyo y no
  diagnóstico, con los umbrales. El aviso del final también nombra la fecha.
- Los umbrales están en el servicio y se calibraron en csf (validación +
  prueba): masa marca en ~5 % de las vistas BI-RADS 1, calcificaciones en ~3 %
  (las benignas son comunes: en BI-RADS 2 marca el 21 %), lo nuevo en ~5 % de
  los pares «estable». Detalle en iaTunning/investigacion-mamografia.md §10.
- Mientras viaje por la ruta de la pierna (`cloudbuild.yaml`), un nodo con el
  conector viejo mandaría el pedido al servicio de pierna: el navegador
  comprueba la forma de la respuesta (`analisisMama`) antes de dibujar.
- No hay correcciones que mandar: los círculos se borran o mueven como cualquier
  anotación. El servicio anota de cada pedido el centro, los estudios, las
  vistas, los puntajes, cuántos hallazgos y la densidad, sin imágenes.
- Prueba sin pacientes: `iaTunning/scripts/mac/mama_prueba_local.sh` (índice de
  juguete con una actual y su previa armadas con imágenes públicas de Chipre,
  el servicio en el 8199 y el proxy de esta rama en el 3006; otros puertos con
  `PUERTO_INDICE`, `PUERTO_SERVICIO`, `PUERTO_PROXY` y `ORIGEN_VISOR`) y el
  visor en el 3007, abierto con
  `/viewer/dicomjson?url=…/study/<actual>/ohif?client=publico&StudyInstanceUIDs=<actual>,<previa>&hangingProtocolId=@toth/mammo`.

## Volumetría cerebral

En una resonancia, «Medir IA» toma la serie T1 3D del cuadro activo (MPRAGE o equivalente: 100 cortes o más, corte de
hasta 1,6 mm, nombre de T1) y la segmenta **en el navegador** con [BrainChop](https://github.com/neuroneural/brainchop)
(`@brainchop/core` 1.1.7, MIT, modelo `mindsnap`, 104 regiones). No hay servicio ni relay: la imagen no sale del equipo.

- `volumetria.ts` (puro, con tests): qué serie sirve, el volumen que recibe el modelo (los cortes ordenados por
  posición, reducidos a ~1 mm promediando bloques cuando la serie viene reconstruida más fina, y un NIfTI-1 con la
  orientación de DICOM pasada de LPS a RAS), la lectura de las etiquetas y las cifras del cuadro.
- `medirVolumetria.ts`: carga los cortes, llama al modelo en un Web Worker (el paquete se carga recién al medir),
  deja las regiones como una segmentación del visor sobre la misma serie (panel de segmentación incluido) y abre
  `CuadroVolumetria.tsx`.
- El cuadro es un **pre-informe** (pre-evaluación no diagnóstica por IA): hipocampo, amígdala, ventrículo lateral,
  tálamo, corteza por lóbulo, sustancia blanca y tejido total, por lado y en mL. No muestra el asta inferior ni la
  asimetría del hipocampo: comparadas con FastSurfer en 140 casos no resultaron confiables.
  Solo cifras: no dice si hay atrofia, porque el modelo no trae valores normales por edad ni volumen intracraneal.
  «Copiar pre-informe» deja el texto; «Quitar contornos» borra la segmentación.
- Corre en WebGPU y, si no hay, en WebGL2. El respaldo por CPU del paquete no se usa: pide cabeceras COOP/COEP, que
  cortarían el enlace entre BioRis y la ventana del visor.
- `.webpack/webpack.base.js` ignora `node:module` y `node:worker_threads` dentro del paquete (rama para Node de su
  envoltorio de WebAssembly, que el navegador nunca ejecuta).

Comparado con FastSurfer en 42 T1 públicas y 98 estudios: el hipocampo sale ~10 % más chico de forma pareja (r 0,89–0,96),
ventrículo lateral r 0,99, corteza por lóbulo r 0,87–0,98. Prueba local sin pacientes:
`iaTunning/scripts/mac/volumetria_prueba_local.sh`.

## Edad ósea

```
navegador ──/api/ia/edadosea?<query de la pierna>──▶ servidor del visor (toth/ia-edadosea.mjs)
servidor del visor ──/study/<estudio>?client= (el manifiesto: sexo, fechas, tamaño y píxel)──▶ relay ──▶ dicom-index
servidor del visor ──/wado (JPEG, ≤2.048 columnas, como la columna)──▶ relay ──▶ dicom-index
servidor del visor ──POST JPEG, con sexo, edad cronológica en meses, filas, columnas y mm en la query──▶ servicio de edad ósea
                   ◀── la edad ósea en meses, la lámina más cercana y las más probables, la edad cronológica, la
                       diferencia en meses y en DE, las 2 DE para la edad, la advertencia, la región analizada y
                       avisos; o 422 si el estudio no trae el sexo (bajo los 3 años ya no rechaza: avisa)
```

- **Es un pre-informe**: el cuadro abre con «Pre-informe · Pre-evaluación no
  diagnóstica por IA» (`AVISO_PREINFORME` en `edadosea.ts`), antes de cualquier
  cifra, y el botón dice «Copiar pre-informe». La edad ósea la determina el
  radiólogo, que mira la placa y deja su valor; lo que deja escrito sirve para
  reentrenar el modelo.
- **Despliegue**: `toth/cloudbuild.yaml` pone `IA_EDADOSEA_URL` por el túnel del
  relay, con `ia=edadosea` sobre `/ia/pierna` (como la columna, la
  densitometría y la mamografía: el relay no tiene la ruta propia). Sin la
  variable, el botón avisa en una placa de mano que la edad ósea no está
  disponible. `toth/Dockerfile` copia `ia-edadosea.mjs` junto a los demás.
- **La fecha de nacimiento no viaja**: el servidor del visor calcula la edad
  cronológica en meses (`mesesEntre`) y manda sólo eso y el sexo.
- **Cuándo es edad ósea** (`esEdadOsea` en `edadosea.ts`): una CR o DX que no es
  una placa alta (esas siguen siendo pierna o columna) y que lo dice en alguna
  parte: `BodyPartExamined` contiene mano, hand, carpo, muñeca o wrist, o la
  descripción del estudio o de la serie contiene «edad ósea» o «carpo». En los
  estudios reales las descripciones vienen vacías o «NA» casi siempre y la parte
  del cuerpo no es fiable: si nada lo dice, el botón va a caderas como antes. El
  manifiesto del visor no trae `BodyPartExamined`: se lee del archivo ya bajado
  (`parteDelCuerpo`). El comando `medirEdadOsea` existe suelto para forzarlo.
- **El sexo y la edad los pone el servidor del visor**, no el navegador: salen
  del manifiesto del estudio (`study.patient_sex`, `study.patient_birth_date`,
  `study.study_date`), junto con el tamaño y el píxel de la instancia
  (`image_rows`, `image_columns`, `pixel_spacing`; si el índice no los trae,
  valen los que mandó el navegador). Una instancia que no está en ese
  manifiesto no se mide. La respuesta vuelve rearmada campo por campo
  (`camposRespuesta`), cada uno con su tipo y su rango comprobados: los números,
  finitos y dentro de lo posible; los textos, recortados; las láminas probables,
  no más de tres, con meses enteros de 0 a 240 y probabilidad de 0 a 1. Pasa lo
  que el cuadro muestra y el sexo con que se estimó; la fecha de nacimiento no
  vuelve. El servidor no registra esos valores.
- **El cuadro** (`CuadroEdadOsea`, a la derecha, arrastrable) muestra lo que
  pidió el radiólogo: la edad ósea (el valor fino del modelo, en años y meses)
  con su incertidumbre, el sexo, la lámina más cercana, la edad cronológica (si
  el estudio trae las fechas), la diferencia con ella en meses (ósea −
  cronológica) y, si el servicio dio las 2 DE para esa edad, también en
  desviaciones estándar; «2 DE para la edad: N meses»; las dos o tres láminas
  más probables con su porcentaje, marcadas «(aprox.)» cuando no salen de la
  distribución del modelo sino de su error de validación (`probables_origen`
  empieza por «aproximada»); los avisos, y la advertencia del servicio en letra
  chica. De las láminas sólo va su edad: no se muestran láminas ni imágenes del
  atlas, que tienen derechos de autor, ni mapas de calor.
- **Sin calificativos**: ni el cuadro ni el informe dicen si la edad ósea es
  concordante, adelantada o retrasada, ni nada equivalente. Sólo cifras; la
  conclusión es del radiólogo. Una prueba lo asegura (`edadosea.test.ts`, «sin
  calificativos»): revisa el informe y el texto de los archivos del cuadro.
- **Corrección**: un campo con años y meses, que parte en el valor de la IA.
  «Confirmar» lo manda a `/api/ia/edadosea/correccion` (con la query de la
  medición): `{modelo, edad_ia_meses, edad_meses}`; el servidor agrega el centro
  y los UID y lo pasa al servicio como JSON, por la misma ruta. Confirmar sin
  cambiar el valor también se guarda: es una confirmación. Nunca van datos del
  paciente.
  Con el valor corregido en el campo, la diferencia se recalcula en el
  navegador: en meses, y en DE como (ósea − cronológica) / (2 DE / 2), con un
  decimal (`diferenciaConCronologica`). Sin corrección valen las cifras del
  servicio.
- **«Copiar informe»** deja en el portapapeles el texto con el formato que
  pidió el radiólogo, de una a tres líneas y sin conclusión:

  ```
  Edad ósea (Greulich y Pyle): 9 años 2 meses.
  Edad cronológica: 9 años 6 meses.
  2 desviaciones estándar para la edad: 20 meses.
  ```

  La segunda línea va sólo si hay edad cronológica y la tercera sólo si el
  servicio dio las 2 DE (redondeadas al entero). Lo arma el navegador
  (`textoInforme`) y no usa el `informe` del servicio, para que siga al valor
  que quedó en el campo.
- **La región** que analizó el modelo se dibuja tenue y punteada mientras el
  cuadro esté abierto (`regionEdadOsea.ts`): no es una medición, como las
  vértebras de la columna.
- Variables del servidor del visor: `IA_EDADOSEA_URL` (sin ella, 503) e
  `IA_EDADOSEA_TOKEN` (su Bearer), con el mismo estilo que las demás.
- **Quedan pendientes**: el campo de talla y la talla adulta, el análisis
  evolutivo con los exámenes previos, y TW3.

## Probar en local

```bash
# 1. El servicio en el Supermicro (GPU1): con la unidad de «Para producción», o a mano:
#    ssh toth@10.10.10.2 'cd ~/iaTunning/scripts; env CUDA_VISIBLE_DEVICES=1 ../envs/caderas/.venv/bin/python -m uvicorn servicio_caderas:app --host 0.0.0.0 --port 8096'
# 2. El proxy, con la clave del servicio (sin escribirla a disco):
IA_CADERAS_URL=http://10.10.10.2:8096/ia/caderas \
IA_CADERAS_TOKEN="$(ssh toth@10.10.10.2 head -1 .config/ia/api-keys)" \
IA_PIERNA_URL=http://10.10.10.2:8098/ia/pierna \
IA_PIERNA_TOKEN="$(ssh toth@10.10.10.2 head -1 .config/ia/api-keys)" \
RELAY_REQUEST_TOKEN=... node toth/relay-proxy.mjs
# 3. El visor
APP_CONFIG=config/toth.js pnpm dev
```

Sin datos de pacientes: `iaTunning/scripts/mac/indice_publico.py` hace de dicom-index con RX públicas
(AV-DDH, BMPLE) y su docstring trae los servicios en el Mac (puertos 8196 y 8198, correcciones a un archivo aparte) y
el proxy con `RELAY_BASE=http://localhost:3011`. Así se probó el Cobb el 2026-11-03. Para la columna no hay placas
públicas: sirve una dibujada por programa (`columna-*.jpg`), que el modelo reconoce igual; las entradas
`indice-columna`, `columna-prueba` y `proxy-columna-local` de `iaTunning/.claude/launch.json` arman ese entorno
(2026-11-19).

Para la densitometría hay estudios ficticios de los dos tipos (páginas como las de csf; SR y PDF como los de
Radymed): `iaTunning/scripts/mac/dxa_prueba_local.sh` levanta el índice de juguete, el servicio y este proxy, y su
docstring y el de `indice_dxa.py` traen las direcciones (entradas `dxa-prueba-servicios` y `ohif-toth-dxa` de
`iaTunning/.claude/launch.json`, 2026-11-23).

Para la edad ósea, el proxy con `IA_EDADOSEA_URL=http://127.0.0.1:8092/ia/edadosea` (más `RELAY_BASE`, `PROXY_PORT` y
`ALLOWED_ORIGIN`, como en las pruebas de arriba). El índice de juguete tiene que servir, además del manifiesto para el
visor y el JPEG, el manifiesto del estudio en `/study/<uid>?client=` con la forma de dicom-index (`study` con el sexo y
las fechas; `series[].instances[]` con `sop_iuid`, `image_rows`, `image_columns` y `pixel_spacing`): los índices de
juguete que hay hoy no lo tienen.

Tests: `node --test toth/*.test.mjs` y `npx jest` en esta carpeta (`cobb.test.ts` carga Cornerstone).

## En producción

1. **Servicio** en el Supermicro (GPU1): `iaTunning/servicios/ia-caderas.service`
   e `ia-pierna.service` (puerto 8098).
2. **Túnel**: `POST /ia/caderas` en `dicom-relay/main.py`; el conector del
   Supermicro (`iaTunning/scripts/conector_relay.py`, `ConectorPorRuta`)
   manda esa ruta a `http://127.0.0.1:8096`. Igual `POST /ia/pierna` →
   `http://127.0.0.1:8098` (`UPSTREAM_RUTAS` en `ia-conector.service`).
3. **Servidor del visor** (Cloud Run, `toth/cloudbuild.yaml`):
   `IA_CADERAS_URL=$_RELAY_BASE/ia/caderas?client=$_IA_NODO` y
   `IA_CADERAS_TOKEN` desde Secret Manager; ídem `IA_PIERNA_URL` e
   `IA_PIERNA_TOKEN`, e `IA_COLUMNA_URL` e `IA_COLUMNA_TOKEN`. Sin ellas el botón avisa que la medición no está
   configurada.
4. **Densitometría** (2026-11-23). El servicio `ia-dxa` (puerto 8097) corre en el Mac con los demás
   (`iaTunning/scripts/mac/respaldo_mac.py`, entorno `~/ia-respaldo/venv-dxa`; no es esencial) y el conector lo
   alcanza por `/ia/pierna` con `ia=dxa` (alias en `conector_relay.py`, como la columna). `cloudbuild.yaml` ya trae
   `IA_DXA_URL` e `IA_DXA_TOKEN`: falta desplegar el visor desde esta rama. Sin `IA_DXA_URL` el botón responde, en
   una densitometría, que el informe no está disponible.
