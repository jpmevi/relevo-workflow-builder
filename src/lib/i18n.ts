import type { ConnectionProblem, IssueCode } from "@/engine/graph";
import type { NodeType, Operator, TransformOp } from "@/engine/types";
import type { StepStatus } from "@/engine/runner";

export type Lang = "en" | "es";
export const langs = ["en", "es"] as const;

const en = {
  title: "Relevo: visual workflow builder",
  description: "Connect blocks on a line and watch real data travel from one to the next. A working demo with made-up data.",
  h1: "Relevo, visual workflow builder",
  skip: "Skip to the flow",
  otherLang: "Español",
  flows: "Flows",
  demo: "Demo with made-up data. Your space is private and is deleted after 24 hours.",
  demoShort: "Demo with made-up data",
  tabs: { try: "Try it", runs: "Runs", results: "Results" },
  close: "Close",
  done: "Done",
  cancel: "Cancel",
  loading: "Opening your space…",
  live: { on: "Live", connecting: "Connecting", paused: "Paused", offline: "Offline", resume: "Resume live view" },
  offlineNote: "No connection. Your changes stay here and are saved when it comes back.",
  save: { saved: "Draft saved", saving: "Saving draft", dirty: "Draft not saved yet", error: "Draft not saved" },
  version: {
    active: (n: number) => `Version ${n} is active`, none: "Not active", changes: "Your draft has changes", same: "The draft matches the active version",
    activate: "Activate draft", list: "Versions", back: "Go back to this one", current: "Active", number: (n: number) => `Version ${n}`, blocks: (n: number) => (n === 1 ? "1 block" : `${n} blocks`),
    activated: (n: number) => `Version ${n} is now active.`, restored: (n: number) => `Version ${n} is active and copied to your draft.`,
  },
  palette: { title: "Add a block", hint: "Drag it to the line, or click it to add it after the selected block" },
  tools: {
    undo: "Undo", redo: "Redo", arrange: "Arrange", zoomIn: "Zoom in", zoomOut: "Zoom out", fit: "See the whole flow", keys: "Keyboard shortcuts",
    newFlow: "New flow", canvas: "Flow canvas",
  },
  keys: [
    ["Tab", "Go from block to block"], ["Enter", "Open the block"], ["Arrows", "Move the selected blocks"], ["Ctrl + D", "Duplicate"], ["Delete", "Delete"],
    ["Ctrl + Z", "Undo"], ["Ctrl + Shift + Z", "Redo"], ["Ctrl + A", "Select all"], ["Shift + drag", "Select an area"], ["L", "Arrange"], ["0", "See the whole flow"],
  ] as [string, string][],
  keysConnect: "To connect without a mouse, open a block and choose the next one under “Goes to”.",
  try: {
    send: "Send order", sendForm: "Send", sending: "Sending…", runNow: "Run now", sendTest: "Send test data",
    draftNote: "Runs your draft.", phone: "Or send it from your phone", phoneHint: (n: number | null) => `Scan it, send the form and watch this screen. It uses the active version${n ? ` (${n})` : ""}.`,
    openForm: "Open the form in a new tab", qrAlt: "QR code that opens the order form",
    fail: "Make a block fail", failHint: (n: number) => (n >= 4 ? "Fails every try, then you can run it again from there." : n === 1 ? "Fails once, then recovers." : `Fails ${n} times, then recovers.`),
    failBlock: "Block that fails", failTimes: "How many times", once: "Once", twice: "Twice", always: "Every try",
    hook: "Address for the webhook", copy: "Copy", copied: "Copied", example: "Example request",
    scheduleTitle: "Runs by itself once a day", scheduleDaily: "The active version runs between 13:00 and 14:00 UTC, while your space exists.",
    scheduleNo: "This will not run by itself. The free server only starts scheduled work once a day.",
    noTrigger: "Add a starting block to try this flow.", fixFirst: "Fix the marked blocks before running.",
  },
  runs: {
    empty: "No runs yet", emptyHint: "Send the form and each step will be listed here, with what went in and what came out.", back: "All runs", in: "In", out: "Out", nothing: "Nothing",
    from: { form: "Phone or public form", test: "Test of the draft", webhook: "Webhook", schedule: "Schedule", manual: "Run now" } as Record<string, string>,
    again: (name: string) => `Run again from “${name}”`, attempts: (n: number) => (n === 1 ? "1 try" : `${n} tries`), attempt: (n: number) => `Try ${n}`, show: "Show on the line",
    loading: "Loading runs…", finished: (ms: string) => `Finished in ${ms}`, stopped: "Stopped at a block",
    summary: { queued: "Waiting", running: "Running", succeeded: "Finished", failed: "Failed" } as Record<string, string>,
  },
  results: {
    documents: "Documents", tables: "Tables", inbox: "Team inbox", noDocuments: "The PDFs your flows create appear here.", noTables: "The rows your flows save appear here.",
    noInbox: "The messages your flows send to the team appear here.", download: (n: string) => `Download ${n}`, row: "Row",
  },
  status: { waiting: "Waiting", running: "Running", succeeded: "Done", failed: "Failed", retrying: "Retrying", skipped: "Not needed" } as Record<StepStatus, string>,
  retryIn: (n: number, s: number) => (s > 0 ? `Try ${n} in ${s} s` : `Try ${n} now`),
  step: { arrives: "Data arrived" },
  types: {
    form: ["Form", "Starts when someone sends it"], webhook: ["Webhook", "Starts when another system calls"], schedule: ["Schedule", "Starts by the clock"],
    condition: ["Condition", "Splits the line in two"], transform: ["Transform", "Changes or calculates data"], pdf: ["Create PDF", "Makes a document"],
    table: ["Save row", "Adds a row to a table"], http: ["Call API", "Asks another system"], notify: ["Tell the team", "Sends a message to the inbox"],
  } as Record<NodeType, [string, string]>,
  groups: { start: "Start", logic: "Logic", action: "Action" },
  ports: { yes: "Yes", no: "No", out: "Then" },
  block: {
    name: "Block name", duplicate: "Duplicate", remove: "Delete block", goesTo: "Goes to", choose: "Choose a block…", unlink: (n: string) => `Disconnect from ${n}`, nowhere: "Ends here",
    insert: "Insert data", pick: "Choose data from an earlier block", noData: "Connect this block after another one to use its data.", removeData: (n: string) => `Remove ${n}`, lost: "Missing data",
    example: "Example", addAfter: (n: string) => `Add a block after ${n}`,
    formTitle: "Form title", fields: "Questions", field: "Question", type: "Type", required: "Required", sample: "Example", addField: "Add a question", removeField: (n: string) => `Remove ${n}`,
    data: "Data it receives", addData: "Add a value", fieldTypes: { text: "Text", email: "Email", number: "Number" },
    signed: "Accept only signed calls", signedHint: "The caller signs the body with this key (HMAC SHA-256) in the X-Relevo-Signature header.", secret: "Signing key",
    every: "How often", frequencies: { daily: "Every day", hourly: "Every hour", quarter: "Every 15 minutes" },
    match: "Take “Yes” when", all: "all are true", any: "any is true", rule: (n: number) => `Rule ${n}`, left: "This value", op: "Comparison", right: "Compared with", addRule: "Add a rule", removeRule: (n: number) => `Remove rule ${n}`,
    outputs: "Results", output: (n: number) => `Result ${n}`, outName: "Result name", operation: "Operation", a: "Value", b: "With", addOutput: "Add a result", removeOutput: (n: string) => `Remove ${n}`,
    heading: "Document title", to: "Addressed to", concept: "Description", amount: "Amount", note: "Note (optional)",
    table: "Table", columns: "Columns", column: "Column", value: "Value", addColumn: "Add a column", removeColumn: (n: string) => `Remove ${n}`,
    destination: "Destination", destinations: { demo: "Relevo test API", rates: "Frankfurter exchange rates" }, destinationHint: "Only these destinations are allowed, to keep the server safe.",
    method: "Method", path: "Path", pathHints: { demo: "/stock?sku=…, /sales or /reservations", rates: "/latest?base=USD&symbols=EUR" }, body: "Data to send", addBody: "Add a value",
    messageTitle: "Message title", message: "Message",
  },
  ops: { gt: "is greater than", gte: "is at least", lt: "is less than", lte: "is at most", eq: "is equal to", neq: "is different from", contains: "contains", empty: "is empty", not_empty: "is not empty" } as Record<Operator, string>,
  opSigns: { gt: ">", gte: "≥", lt: "<", lte: "≤", eq: "=", neq: "≠", contains: "contains", empty: "is empty", not_empty: "has a value" } as Record<Operator, string>,
  transforms: { join: "Join text", upper: "Capital letters", lower: "Small letters", trim: "Remove outer spaces", add: "Add", subtract: "Subtract", multiply: "Multiply by", divide: "Divide by", round: "Round to decimals", money: "Format as dollars" } as Record<TransformOp, string>,
  issues: {
    title: (n: number) => (n === 1 ? "1 thing to fix" : `${n} things to fix`),
    codes: {
      empty_flow: "Add a starting block to begin.", no_trigger: "The flow needs a starting block.", many_triggers: "A flow can only have one start. Delete this one.", unreachable: "Nothing leads here. Connect a block to it.",
      cycle: "This block is in a loop that would never end. Remove one connection.", missing_port: "Connect “Yes” or “No” to another block.", empty_field: "Fill in the empty field.", unknown_ref: "It uses data that is not available here. Choose it again.",
      duplicate_key: "Two names are the same. Change one.", bad_path: "The path must start with / and fixed text.",
    } as Record<IssueCode, string>,
  },
  connect: {
    self: "A block cannot connect to itself.", into_trigger: "The start cannot receive connections.", duplicate: "Those blocks are already connected.", cycle: "That would make a loop that never ends.", missing: "Drop it on a block to connect.", port: "That exit does not exist.",
  } as Record<ConnectionProblem, string>,
  errors: {
    simulated: "Failure caused on purpose", http_status: (d: string) => `The API answered with error ${d}`, not_json: "The API did not answer with JSON", not_a_number: (d: string) => (d ? `“${d}” is not a number` : "A number is missing"), divide_by_zero: "Cannot divide by zero",
    fetch_blocked: "Destination not allowed", fetch_redirect: "The API tried to redirect, which is not allowed", fetch_too_large: "The answer was too large", fetch_timeout: "The API took too long", fetch_unreachable: "The API could not be reached", internal: "Internal error", interrupted: "It was interrupted too many times",
  } as Record<string, string | ((d: string) => string)>,
  api: {
    run_limit: "You reached 60 runs this hour. Wait a little and try again.", flow_limit: "You have reached 8 flows, the maximum for this demo.", too_fast: "Too many at once. Wait a minute.", space_limit: "Too many spaces were opened from your network. Try again in an hour.", live_limit: "The live view reached its hourly limit.",
    broken_flow: "Fix the marked blocks first.", stale: "This flow changed in another tab, so the newest version was loaded.", no_space: "Your space has expired. Reload the page to get a new one.", offline: "No connection. Check it and try again.", invalid: "Check the marked fields.", block_limit: "This flow already has 120 blocks, the maximum.", other: "Something went wrong. Try again.",
  } as Record<string, string>,
  form: { sent: "Sent", sentHint: "Look at the other screen.", another: "Send another", required: "Fill in this field", bad: { number: "Write a number", email: "Write an email address", text: "Check this field" }, expired: "This form has closed", expiredHint: "Demo spaces are deleted after 24 hours. Open Relevo again to get a new code.", open: "Open Relevo", demo: "Demo. Do not write real personal data." },
  notFound: "This page does not exist", home: "Go to Relevo",
};

export type Dict = typeof en;

const es: Dict = {
  title: "Relevo: constructor visual de automatizaciones",
  description: "Conecta bloques en una línea y mira viajar datos reales de uno a otro. Una demostración que funciona, con datos inventados.",
  h1: "Relevo, constructor visual de automatizaciones",
  skip: "Ir al flujo",
  otherLang: "English",
  flows: "Flujos",
  demo: "Demostración con datos inventados. Tu espacio es privado y se borra a las 24 horas.",
  demoShort: "Demostración con datos inventados",
  tabs: { try: "Probar", runs: "Ejecuciones", results: "Resultados" },
  close: "Cerrar",
  done: "Listo",
  cancel: "Cancelar",
  loading: "Abriendo tu espacio…",
  live: { on: "En vivo", connecting: "Conectando", paused: "En pausa", offline: "Sin conexión", resume: "Reanudar vista en vivo" },
  offlineNote: "Sin conexión. Tus cambios siguen aquí y se guardan cuando vuelva.",
  save: { saved: "Borrador guardado", saving: "Guardando borrador", dirty: "Borrador sin guardar", error: "No se guardó el borrador" },
  version: {
    active: (n) => `Versión ${n} activa`, none: "Sin activar", changes: "Tu borrador tiene cambios", same: "El borrador es igual a la versión activa",
    activate: "Activar borrador", list: "Versiones", back: "Volver a esta", current: "Activa", number: (n) => `Versión ${n}`, blocks: (n) => (n === 1 ? "1 bloque" : `${n} bloques`),
    activated: (n) => `La versión ${n} ya está activa.`, restored: (n) => `La versión ${n} está activa y copiada en tu borrador.`,
  },
  palette: { title: "Agregar un bloque", hint: "Arrástralo a la línea, o haz clic para agregarlo después del bloque elegido" },
  tools: {
    undo: "Deshacer", redo: "Rehacer", arrange: "Ordenar", zoomIn: "Acercar", zoomOut: "Alejar", fit: "Ver todo el flujo", keys: "Atajos de teclado",
    newFlow: "Flujo nuevo", canvas: "Lienzo del flujo",
  },
  keys: [
    ["Tab", "Ir de bloque en bloque"], ["Enter", "Abrir el bloque"], ["Flechas", "Mover los bloques elegidos"], ["Ctrl + D", "Duplicar"], ["Supr", "Borrar"],
    ["Ctrl + Z", "Deshacer"], ["Ctrl + Mayús + Z", "Rehacer"], ["Ctrl + A", "Elegir todo"], ["Mayús + arrastrar", "Elegir un área"], ["L", "Ordenar"], ["0", "Ver todo el flujo"],
  ],
  keysConnect: "Para conectar sin ratón, abre un bloque y elige el siguiente en «Sigue a».",
  try: {
    send: "Enviar pedido", sendForm: "Enviar", sending: "Enviando…", runNow: "Ejecutar ahora", sendTest: "Enviar datos de prueba",
    draftNote: "Ejecuta tu borrador.", phone: "O envíalo desde tu celular", phoneHint: (n) => `Escanéalo, envía el formulario y mira esta pantalla. Usa la versión activa${n ? ` (${n})` : ""}.`,
    openForm: "Abrir el formulario en otra pestaña", qrAlt: "Código QR que abre el formulario de pedido",
    fail: "Provocar un fallo", failHint: (n) => (n >= 4 ? "Falla en todos los intentos y luego puedes seguir desde ahí." : n === 1 ? "Falla una vez y se recupera." : `Falla ${n} veces y se recupera.`),
    failBlock: "Bloque que falla", failTimes: "Cuántas veces", once: "Una vez", twice: "Dos veces", always: "Siempre",
    hook: "Dirección del webhook", copy: "Copiar", copied: "Copiado", example: "Ejemplo de llamada",
    scheduleTitle: "Corre solo una vez al día", scheduleDaily: "La versión activa corre entre las 13:00 y las 14:00 UTC, mientras exista tu espacio.",
    scheduleNo: "No correrá solo. El servidor gratuito inicia tareas programadas una vez al día.",
    noTrigger: "Agrega un bloque de inicio para probar este flujo.", fixFirst: "Corrige los bloques marcados antes de ejecutar.",
  },
  runs: {
    empty: "Aún no hay ejecuciones", emptyHint: "Envía el formulario y aquí verás cada paso, con lo que entró y lo que salió.", back: "Todas", in: "Entró", out: "Salió", nothing: "Nada",
    from: { form: "Celular o formulario público", test: "Prueba del borrador", webhook: "Webhook", schedule: "Horario", manual: "Ejecutar ahora" },
    again: (n) => `Ejecutar de nuevo desde «${n}»`, attempts: (n) => (n === 1 ? "1 intento" : `${n} intentos`), attempt: (n) => `Intento ${n}`, show: "Ver en la línea",
    loading: "Cargando ejecuciones…", finished: (ms) => `Terminó en ${ms}`, stopped: "Se detuvo en un bloque",
    summary: { queued: "En espera", running: "Corriendo", succeeded: "Terminó", failed: "Falló" },
  },
  results: {
    documents: "Documentos", tables: "Tablas", inbox: "Bandeja del equipo", noDocuments: "Aquí aparecen los PDF que crean tus flujos.", noTables: "Aquí aparecen las filas que guardan tus flujos.",
    noInbox: "Aquí aparecen los avisos que tus flujos envían al equipo.", download: (n) => `Descargar ${n}`, row: "Fila",
  },
  status: { waiting: "En espera", running: "Corriendo", succeeded: "Listo", failed: "Falló", retrying: "Reintentando", skipped: "No hizo falta" },
  retryIn: (n, s) => (s > 0 ? `Intento ${n} en ${s} s` : `Intento ${n} ahora`),
  step: { arrives: "Llegaron datos" },
  types: {
    form: ["Formulario", "Empieza cuando alguien lo envía"], webhook: ["Webhook", "Empieza cuando otro sistema llama"], schedule: ["Horario", "Empieza según el reloj"],
    condition: ["Condición", "Divide la línea en dos"], transform: ["Transformar", "Cambia o calcula datos"], pdf: ["Crear PDF", "Genera un documento"],
    table: ["Guardar fila", "Agrega una fila a una tabla"], http: ["Llamar API", "Consulta otro sistema"], notify: ["Avisar", "Envía un aviso a la bandeja"],
  },
  groups: { start: "Inicio", logic: "Lógica", action: "Acción" },
  ports: { yes: "Sí", no: "No", out: "Luego" },
  block: {
    name: "Nombre del bloque", duplicate: "Duplicar", remove: "Borrar bloque", goesTo: "Sigue a", choose: "Elige un bloque…", unlink: (n) => `Desconectar de ${n}`, nowhere: "Termina aquí",
    insert: "Insertar dato", pick: "Elige un dato de un bloque anterior", noData: "Conecta este bloque después de otro para usar sus datos.", removeData: (n) => `Quitar ${n}`, lost: "Dato perdido",
    example: "Ejemplo", addAfter: (n) => `Agregar un bloque después de ${n}`,
    formTitle: "Título del formulario", fields: "Preguntas", field: "Pregunta", type: "Tipo", required: "Obligatoria", sample: "Ejemplo", addField: "Agregar pregunta", removeField: (n) => `Quitar ${n}`,
    data: "Datos que recibe", addData: "Agregar dato", fieldTypes: { text: "Texto", email: "Correo", number: "Número" },
    signed: "Aceptar solo llamadas firmadas", signedHint: "Quien llama firma el contenido con esta clave (HMAC SHA-256) en la cabecera X-Relevo-Signature.", secret: "Clave de firma",
    every: "Cada cuánto", frequencies: { daily: "Cada día", hourly: "Cada hora", quarter: "Cada 15 minutos" },
    match: "Seguir por «Sí» cuando", all: "todo se cumple", any: "algo se cumple", rule: (n) => `Regla ${n}`, left: "Este valor", op: "Comparación", right: "Comparado con", addRule: "Agregar regla", removeRule: (n) => `Quitar regla ${n}`,
    outputs: "Resultados", output: (n) => `Resultado ${n}`, outName: "Nombre del resultado", operation: "Operación", a: "Valor", b: "Con", addOutput: "Agregar resultado", removeOutput: (n) => `Quitar ${n}`,
    heading: "Título del documento", to: "Dirigido a", concept: "Descripción", amount: "Monto", note: "Nota (opcional)",
    table: "Tabla", columns: "Columnas", column: "Columna", value: "Valor", addColumn: "Agregar columna", removeColumn: (n) => `Quitar ${n}`,
    destination: "Destino", destinations: { demo: "API de prueba de Relevo", rates: "Tipos de cambio Frankfurter" }, destinationHint: "Solo se permiten estos destinos, para proteger el servidor.",
    method: "Método", path: "Ruta", pathHints: { demo: "/stock?sku=…, /sales o /reservations", rates: "/latest?base=USD&symbols=EUR" }, body: "Datos que envía", addBody: "Agregar dato",
    messageTitle: "Título del aviso", message: "Mensaje",
  },
  ops: { gt: "es mayor que", gte: "es al menos", lt: "es menor que", lte: "es como máximo", eq: "es igual a", neq: "es distinto de", contains: "contiene", empty: "está vacío", not_empty: "no está vacío" },
  opSigns: { gt: ">", gte: "≥", lt: "<", lte: "≤", eq: "=", neq: "≠", contains: "contiene", empty: "está vacío", not_empty: "tiene valor" },
  transforms: { join: "Unir textos", upper: "Mayúsculas", lower: "Minúsculas", trim: "Quitar espacios de los lados", add: "Sumar", subtract: "Restar", multiply: "Multiplicar por", divide: "Dividir entre", round: "Redondear a decimales", money: "Formato de dólares" },
  issues: {
    title: (n) => (n === 1 ? "1 cosa por corregir" : `${n} cosas por corregir`),
    codes: {
      empty_flow: "Agrega un bloque de inicio para empezar.", no_trigger: "Al flujo le falta un bloque de inicio.", many_triggers: "Un flujo solo puede tener un inicio. Borra este.", unreachable: "Nada llega aquí. Conéctale un bloque.",
      cycle: "Este bloque está en un ciclo que nunca terminaría. Quita una conexión.", missing_port: "Conecta «Sí» o «No» con otro bloque.", empty_field: "Llena el campo vacío.", unknown_ref: "Usa un dato que no está disponible aquí. Elígelo de nuevo.",
      duplicate_key: "Hay dos nombres iguales. Cambia uno.", bad_path: "La ruta debe empezar con / y texto fijo.",
    },
  },
  connect: {
    self: "Un bloque no puede conectarse consigo mismo.", into_trigger: "El inicio no recibe conexiones.", duplicate: "Esos bloques ya están conectados.", cycle: "Eso crearía un ciclo que nunca termina.", missing: "Suéltalo sobre un bloque para conectar.", port: "Esa salida no existe.",
  },
  errors: {
    simulated: "Fallo provocado a propósito", http_status: (d) => `La API respondió con error ${d}`, not_json: "La API no respondió con JSON", not_a_number: (d) => (d ? `«${d}» no es un número` : "Falta un número"), divide_by_zero: "No se puede dividir entre cero",
    fetch_blocked: "Destino no permitido", fetch_redirect: "La API quiso redirigir, y eso no se permite", fetch_too_large: "La respuesta era demasiado grande", fetch_timeout: "La API tardó demasiado", fetch_unreachable: "No se pudo llegar a la API", internal: "Error interno", interrupted: "Se interrumpió demasiadas veces",
  },
  api: {
    run_limit: "Llegaste a 60 ejecuciones en esta hora. Espera un poco e intenta de nuevo.", flow_limit: "Ya tienes 8 flujos, el máximo de esta demostración.", too_fast: "Demasiados a la vez. Espera un minuto.", space_limit: "Se abrieron demasiados espacios desde tu red. Intenta en una hora.", live_limit: "La vista en vivo llegó a su límite por hora.",
    broken_flow: "Corrige primero los bloques marcados.", stale: "Este flujo cambió en otra pestaña y se cargó lo más reciente.", no_space: "Tu espacio venció. Recarga la página para tener uno nuevo.", offline: "Sin conexión. Revísala e intenta de nuevo.", invalid: "Revisa los campos marcados.", block_limit: "Este flujo ya tiene 120 bloques, el máximo.", other: "Algo salió mal. Intenta de nuevo.",
  },
  form: { sent: "Enviado", sentHint: "Mira la otra pantalla.", another: "Enviar otro", required: "Llena este campo", bad: { number: "Escribe un número", email: "Escribe un correo", text: "Revisa este campo" }, expired: "Este formulario ya cerró", expiredHint: "Los espacios de demostración se borran a las 24 horas. Abre Relevo otra vez para tener un código nuevo.", open: "Abrir Relevo", demo: "Demostración. No escribas datos personales reales." },
  notFound: "Esta página no existe", home: "Ir a Relevo",
};

export const dict: Record<Lang, Dict> = { en, es };

export const errorText = (t: Dict, error: { code: string; detail?: string }): string => {
  const e = t.errors[error.code] ?? t.errors.internal!;
  return typeof e === "function" ? e(error.detail ?? "") : e;
};
export const apiText = (t: Dict, code: string): string => t.api[code] ?? t.api.other!;

export const duration = (ms: number): string => (ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`);

const clocks: Partial<Record<Lang, Intl.DateTimeFormat>> = {};
/** The formatter takes long to create on a phone, so it is made once and only when a time is shown. */
export const clock = (iso: string, lang: Lang): string =>
  (clocks[lang] ??= new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit", second: "2-digit" })).format(new Date(iso));
