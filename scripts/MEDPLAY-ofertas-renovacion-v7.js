/*
MEDPLAY v7 — pegar TODO este archivo en la consola de WhatsApp Web.
Selecciona «Todos» y borra cualquier búsqueda antes de ejecutarlo.
Primero revisa los chats y muestra las ofertas; pide una confirmación por lote.
Durante la ejecución no cambies de chat ni escribas en WhatsApp.
Si la versión anterior dejó un borrador incompleto, bórralo antes de ejecutar.
Sin recargar la página, reutiliza la revisión anterior y revalida cada chat.
Para detener: MEDPLAY_OFERTAS.detener()
No incluye chats archivados que no estén en la lista recorrida.
Adaptación del recorrido de chats del script proporcionado por el usuario.
Los selectores de WhatsApp Web pueden cambiar; no usa una API oficial.
*/
(async function ofertasRenovacionMEDPLAY() {
  "use strict";
  const CONFIG = {
    descuentoPorServicio: 2000,
    prefijo: "Hola, te escribimos de MEDPLAY.",
    pausaListaMs: 450,
    pausaEntreEnviosMs: 1800,
    confirmacionEnvioMs: 15000,
    maxPasos: 3000,
    // Este contacto pidió no recibir recordatorios en la captura aportada.
    chatsExcluidos: ["@Ing.andressalaz"],
    registro: "MEDPLAY_OFERTAS_V1"
  };
  const normalizar = texto => String(texto || "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/\s+/g, " ").trim();
  const dinero = valor => "$" + new Intl.NumberFormat("es-CO").format(valor);

  // Funciones puras: no abren chats ni envían mensajes.
  function leerServicios(texto) {
    const limpio = String(texto).replace(/\r/g, "").replace(/\*/g, "")
      .replace(/[\u200B-\u200F\uFEFF]/g, "");
    if (!normalizar(limpio).startsWith(CONFIG.prefijo)) {
      throw new Error("El mensaje no comienza con el aviso de MEDPLAY.");
    }
    const inicios = [...limpio.matchAll(/(?:^|\n)[ \t]*(?:[•·▪●-][ \t]*)?Tu[ \t]+/gi)];
    if (!inicios.length) throw new Error("No se encontraron líneas de servicios que comiencen con Tu.");
    const servicios = inicios.map((inicio, i) => {
      const bloque = limpio.slice(inicio.index + inicio[0].length,
        inicios[i + 1]?.index ?? limpio.length);
      const nombre = bloque.match(/^([\s\S]+?)(?:,?\s+con\s+el\s+correo\b|,?\s+vence\b|\s+tiene\s+un\s+costo)/i)?.[1]?.trim();
      const precios = [...bloque.matchAll(/tiene\s+un\s+costo\s+de\s*\$\s*([\d.,]+)/gi)];
      if (!nombre || precios.length !== 1) {
        throw new Error("Servicio o precio ambiguo; se omite todo el chat.");
      }
      // Solo pesos enteros: 7900, 7.900 o 7,900. No adivina decimales.
      const importe = precios[0][1].replace(/[.,]$/, "");
      if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(importe)) {
        throw new Error("Formato de precio no reconocido: " + importe);
      }
      const anterior = Number(importe.replace(/[.,]/g, ""));
      if (!Number.isSafeInteger(anterior) || anterior <= CONFIG.descuentoPorServicio) {
        throw new Error("El descuento dejaría un precio inválido.");
      }
      return { nombre: normalizar(nombre), anterior, oferta: anterior - CONFIG.descuentoPorServicio };
    });
    // Cada precio de servicio debe pertenecer a un bloque reconocido.
    const cantidadPrecios = [...limpio.matchAll(/tiene\s+un\s+costo\s+de/gi)].length;
    if (cantidadPrecios !== servicios.length) {
      throw new Error("Hay precios sin servicio reconocido; se omite todo el chat.");
    }
    return servicios;
  }
  function crearOferta(servicios) {
    const total = servicios.reduce((suma, servicio) => suma + servicio.oferta, 0);
    return "Hola 👋\n\nTenemos una oferta de renovación para ti en MEDPLAY.\n\n" +
      "Te descontamos " + dinero(CONFIG.descuentoPorServicio) + " en cada servicio:\n\n" +
      servicios.map(s => "• " + s.nombre + "\nAntes: " + dinero(s.anterior) +
        "\nAhora: " + dinero(s.oferta)).join("\n\n") +
      "\n\nTotal a pagar: " + dinero(total) + "." +
      "\nAhorras " + dinero(servicios.length * CONFIG.descuentoPorServicio) + "." +
      "\n\n¿Deseas aprovechar esta oferta y renovar?" +
      "\n\nPARA PAGOS POR NEQUI SOLICITAR EL QR POR FAVOR";
  }
  function recuperarRevision(anterior, registroActual) {
    const resultado = [];
    const ids = new Set();
    if (!(anterior?.version >= 5) || !Array.isArray(anterior.ofertas)) return resultado;
    for (const oferta of anterior.ofertas) {
      if (!oferta || typeof oferta.chat !== "string" || typeof oferta.id !== "string" ||
          typeof oferta.original !== "string" || registroActual[oferta.id] || ids.has(oferta.id)) continue;
      if (CONFIG.chatsExcluidos.some(chat => normalizar(chat).toLowerCase() === normalizar(oferta.chat).toLowerCase())) continue;
      const servicios = leerServicios(oferta.original);
      resultado.push({chat: oferta.chat, id: oferta.id, original: oferta.original,
        servicios, texto: crearOferta(servicios), total: servicios.reduce((suma, s) => suma + s.oferta, 0)});
      ids.add(oferta.id);
    }
    return resultado;
  }

  if (globalThis.MEDPLAY_OFERTAS?.ejecutando) {
    alert("Ya hay una revisión de ofertas en ejecución.");
    return;
  }
  const revisionAnterior = globalThis.MEDPLAY_OFERTAS;
  const control = globalThis.MEDPLAY_OFERTAS = {
    version: 7, ejecutando: true, cancelado: false, ofertas: [], resultados: [], candidatos: [],
    fase: "Iniciando", pasos: 0,
    detener() { this.cancelado = true; console.warn("Deteniendo MEDPLAY..."); }
  };
  let estadoVisual;
  function informar(texto) {
    control.fase = texto;
    if (estadoVisual) estadoVisual.textContent = "MEDPLAY v7 · " + texto;
    console.log("[MEDPLAY] " + texto);
  }
  function mostrarEstado() {
    document.getElementById("medplay-ofertas-estado")?.remove();
    const caja = document.createElement("div");
    caja.id = "medplay-ofertas-estado";
    caja.style.cssText = "position:fixed;top:8px;right:8px;z-index:2147483647;background:#12382e;color:white;padding:12px;border:2px solid #25d366;border-radius:8px;font:14px Arial;max-width:380px;box-shadow:0 3px 16px #0008";
    estadoVisual = document.createElement("div");
    caja.appendChild(estadoVisual);
    const parar = document.createElement("button");
    parar.textContent = "Detener";
    parar.style.cssText = "margin-top:8px;padding:5px 12px;cursor:pointer";
    parar.onclick = () => {
      if (control.ejecutando) { control.detener(); informar("Deteniendo..."); }
      else caja.remove();
    };
    caja.appendChild(parar);
    document.body.appendChild(caja);
  }
  const dormir = ms => new Promise(resolve => setTimeout(resolve, ms));
  const comprobarParada = () => {
    if (control.cancelado) throw new Error("Ejecución detenida por el usuario.");
  };
  async function esperar(fn, plazo = 12000) {
    const inicio = Date.now();
    while (Date.now() - inicio < plazo) {
      comprobarParada();
      const valor = fn();
      if (valor) return valor;
      await dormir(150);
    }
    const error = new Error("WhatsApp no confirmó el estado esperado a tiempo.");
    error.codigo = "ESPERA_AGOTADA";
    throw error;
  }
  const visible = el => !!el && el.getClientRects().length > 0;
  let registro;
  let panel;
  function cargarRegistro() {
    const datos = JSON.parse(localStorage.getItem(CONFIG.registro) || "{}");
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) {
      throw new Error("El registro local no es válido.");
    }
    return datos;
  }
  function guardar(id, estado) {
    // Un intento sin confirmación también bloquea reenvíos automáticos.
    registro = cargarRegistro();
    registro[id] = { estado, fecha: new Date().toISOString() };
    localStorage.setItem(CONFIG.registro, JSON.stringify(registro));
  }
  function filas() {
    for (const selector of ['[role="row"]', '[role="listitem"]', '[data-testid="cell-frame-container"]']) {
      const elementos = [...panel.querySelectorAll(selector)].filter(visible);
      if (elementos.length) return elementos;
    }
    return [];
  }
  function tituloFila(fila) {
    const titulo = fila.querySelector('[data-testid="cell-frame-title"] [title], [data-testid="cell-frame-title"]') ||
      [...fila.querySelectorAll('span[title]')].find(el =>
        !normalizar(el.getAttribute("title")).includes(CONFIG.prefijo));
    const valor = titulo?.getAttribute("title") || titulo?.innerText;
    if (valor) return normalizar(valor);
    // Algunas versiones no ponen title ni dir en el nombre.
    const texto = fila.innerText || "";
    return texto.split(/\n/).map(normalizar).find(linea => linea &&
      !linea.includes(CONFIG.prefijo) && !/^\d{1,2}:\d{2}/.test(linea)) || "";
  }
  function coincideVista(fila) {
    // La vista previa solo sirve para encontrar candidatos. El mensaje completo,
    // su posición y dirección se comprueban dentro del chat antes de ofrecer nada.
    const textos = [fila.innerText, fila.textContent,
      ...[...fila.querySelectorAll('[title], [aria-label]')].flatMap(el =>
        [el.getAttribute("title"), el.getAttribute("aria-label")])];
    return textos.some(texto => normalizar(texto).includes(CONFIG.prefijo));
  }
  function contenedorLista() {
    return [panel, ...panel.querySelectorAll("*")].filter(el =>
      el.clientHeight > 100 && el.scrollHeight > el.clientHeight + 20)
      .sort((a, b) => (b.scrollHeight - b.clientHeight) -
        (a.scrollHeight - a.clientHeight))[0] || panel;
  }
  async function recorrer(visitar, informarPasos = false) {
    const scroll = contenedorLista();
    scroll.scrollTop = 0;
    await dormir(700);
    let fin = 0;
    for (let paso = 0; paso < CONFIG.maxPasos; paso++) {
      comprobarParada();
      const actuales = filas();
      if (paso === 0 && !actuales.length) {
        throw new Error("No se reconocieron filas de chats. Revisa MEDPLAY_OFERTAS.diagnostico().");
      }
      const resultado = visitar(actuales);
      if (resultado) return resultado;
      if (informarPasos && paso % 10 === 0) {
        control.pasos = paso;
        informar("Buscando · paso " + paso + " · candidatos: " + control.candidatos.length);
      }
      const antes = scroll.scrollTop;
      scroll.scrollTop = Math.min(antes + Math.max(200, scroll.clientHeight * 0.7),
        scroll.scrollHeight - scroll.clientHeight);
      await dormir(CONFIG.pausaListaMs);
      fin = Math.abs(scroll.scrollTop - antes) < 2 ? fin + 1 : 0;
      if (fin >= 8) return null;
    }
    throw new Error("Se alcanzó maxPasos sin completar la lista; aumenta CONFIG.maxPasos.");
  }
  // Selectores confirmados por el diagnóstico del WhatsApp del usuario.
  // Contar TODOS los contenedores incluye mensajes recibidos y multimedia.
  const SELECTOR_MENSAJE = '[data-testid="msg-container"], [data-id^="true_"], [data-id^="false_"], .message-in, .message-out';
  let chatEnRevision = "";
  function principal() {
    const main = document.querySelector("#main");
    if (main && visible(main)) return main;
    // Algunas versiones no conservan #main. Acotar desde el editor del chat
    // permite excluir la lista lateral y no confundir vistas previas con mensajes.
    const editores = [...document.querySelectorAll(
      'footer [contenteditable="true"][role="textbox"], [data-testid="conversation-compose-box-input"]'
    )].filter(el => visible(el) && !panel?.contains(el));
    if (editores.length !== 1) return null;
    let nodo = editores[0].parentElement;
    while (nodo && nodo !== document.body) {
      if (!nodo.contains(panel) && nodo.querySelector(SELECTOR_MENSAJE)) return nodo;
      nodo = nodo.parentElement;
    }
    return null;
  }
  function elementosMensaje() {
    const raiz = principal();
    if (!raiz) return [];
    const encontrados = [...raiz.querySelectorAll(SELECTOR_MENSAJE)];
    // Conservar solo el contenedor exterior de cada mensaje: una cita o un
    // elemento interno con la misma identificación no es un mensaje posterior.
    return encontrados.filter(el => !encontrados.some(otro => otro !== el && otro.contains(el)));
  }
  function cabeceraCorrecta(nombre) {
    const raiz = principal();
    if (!raiz) return false;
    const encabezados = [...raiz.querySelectorAll(
      'header, header *, [role="banner"], [role="banner"] *, [data-testid*="conversation-info-header"]'
    )];
    // Si no hay etiqueta header, exigir un título exacto situado ANTES del
    // primer mensaje en el DOM. Nunca buscar el nombre dentro de los mensajes.
    const primerMensaje = elementosMensaje()[0];
    const alternativos = primerMensaje ? [...raiz.querySelectorAll('[title], [dir="auto"]')]
      .filter(el => !el.contains(primerMensaje) && !primerMensaje.contains(el) &&
        !!(el.compareDocumentPosition(primerMensaje) & Node.DOCUMENT_POSITION_FOLLOWING)) : [];
    return [...encabezados, ...alternativos]
      .some(el => normalizar(el.getAttribute("title")) === normalizar(nombre) ||
        normalizar(el.textContent) === normalizar(nombre));
  }
  function leerMensaje(el) {
    if (!el) return null;
    const idDOM = el.closest('[data-id^="true_"], [data-id^="false_"]')?.getAttribute("data-id") ||
      el.querySelector('[data-id^="true_"], [data-id^="false_"]')?.getAttribute("data-id");
    const seleccionables = [...el.querySelectorAll('.selectable-text, [data-testid="selectable-text"], [data-testid="msg-text"]')];
    const bloques = seleccionables.filter(nodo =>
      !seleccionables.some(otro => otro !== nodo && otro.contains(nodo)));
    // Varias partes independientes (por ejemplo una cita y el texto) requieren
    // revisión; no se concatenan para convertir una cita antigua en una oferta.
    const texto = bloques.length === 1 ? textoConSaltos(bloques[0]) : "";
    // Un mensaje enviado puede repartir párrafos/listas entre varios bloques.
    // Esta lectura solo confirma la oferta; no flexibiliza el lector de avisos.
    const tieneCita = !!el.querySelector('[data-testid*="quoted"], [data-testid*="reply-context"], blockquote');
    const textoConfirmacion = tieneCita ? "" : bloques.map(textoConSaltos).join("\n");
    const metadata = el.querySelector("[data-pre-plain-text]")?.getAttribute("data-pre-plain-text") || "";
    // msg-container no tiene data-id en la estructura aportada. Usar una clave
    // exacta de chat + fecha/remitente + contenido evita depender de ese atributo.
    // Sin metadata no se inventa una identidad. La clave se guarda solo localmente.
    const id = idDOM || (chatEnRevision && metadata && texto ?
      "dom-v4:" + JSON.stringify([normalizar(chatEnRevision), metadata, normalizar(texto)]) : null);
    // Solo iconos pertenecientes a esta burbuja, nunca al panel completo.
    // No usar colores, posición o clases ofuscadas para adivinar el remitente.
    const tieneIcono = selector => [...el.querySelectorAll(selector)].some(icono =>
      !icono.closest('[data-testid*="quoted"], [data-testid*="reply-context"], blockquote'));
    const entrante = el.matches(".message-in") || !!el.querySelector(".message-in") ||
      /^false_/.test(idDOM || "") || tieneIcono('[data-icon="tail-in"]');
    const saliente = !entrante && (el.matches(".message-out") || !!el.querySelector(".message-out") ||
      /^true_/.test(idDOM || "") || tieneIcono('[data-icon="tail-out"], [data-icon="msg-check"], [data-icon="msg-dblcheck"]'));
    return { el, id, texto, textoConfirmacion, saliente, metadata, idNativo: !!idDOM };
  }
  function ultimoMensaje() {
    return leerMensaje(elementosMensaje().at(-1));
  }
  function scrollMensajes() {
    let nodo = ultimoMensaje()?.el.parentElement;
    while (nodo && principal()?.contains(nodo)) {
      if (nodo.clientHeight > 100 && /auto|scroll/.test(getComputedStyle(nodo).overflowY)) return nodo;
      nodo = nodo.parentElement;
    }
    return null;
  }
  function alFinal() {
    const scroll = scrollMensajes();
    if (!scroll) return false;
    return getComputedStyle(scroll).flexDirection === "column-reverse" ?
      Math.abs(scroll.scrollTop) < 8 :
      Math.abs(scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop) < 8;
  }
  function pulsarChat(fila) {
    const nombre = fila.querySelector('[data-testid="cell-frame-title"], span[title]');
    const destino = nombre || fila.querySelector('[role="gridcell"], [tabindex]') || fila;
    destino.scrollIntoView({ block: "nearest" });
    const rect = destino.getBoundingClientRect();
    const opciones = { bubbles: true, cancelable: true, view: window,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, button: 0 };
    // WhatsApp puede abrir la fila en mousedown/pointerdown en vez de click.
    if (typeof PointerEvent === "function") destino.dispatchEvent(new PointerEvent("pointerdown", { ...opciones, buttons: 1, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    destino.dispatchEvent(new MouseEvent("mousedown", { ...opciones, buttons: 1 }));
    if (typeof PointerEvent === "function") destino.dispatchEvent(new PointerEvent("pointerup", { ...opciones, buttons: 0, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    destino.dispatchEvent(new MouseEvent("mouseup", { ...opciones, buttons: 0 }));
    destino.click();
  }
  async function abrir(nombre) {
    const encontrar = lista => {
      const coincidencias = lista.filter(f => tituloFila(f) === nombre && coincideVista(f));
      if (coincidencias.length > 1) throw new Error("Hay varios chats visibles con el mismo nombre.");
      return coincidencias[0];
    };
    const fila = encontrar(filas()) || await recorrer(encontrar);
    if (!fila) throw new Error("El chat ya no muestra el aviso de renovación.");
    informar("Abriendo: " + nombre);
    chatEnRevision = nombre;
    pulsarChat(fila);
    try { await esperar(() => cabeceraCorrecta(nombre) && ultimoMensaje()); }
    catch (error) {
      comprobarParada();
      const motivo = !principal() ? "No se reconoció el panel de conversación" :
        !elementosMensaje().length ? "No se reconocieron los contenedores de mensajes" :
        !cabeceraCorrecta(nombre) ? "El título del chat no coincide o no se pudo leer" : error.message;
      throw new Error(motivo + " en «" + nombre + "». Ejecuta MEDPLAY_OFERTAS.probarChatAbierto().");
    }
    // La lista de mensajes puede abrirse en mensajes no leídos o en una posición anterior.
    let estable = 0;
    let anterior = "";
    for (let intento = 0; intento < 30; intento++) {
      comprobarParada();
      if (!cabeceraCorrecta(nombre)) throw new Error("Cambió el chat activo.");
      const bajar = principal().querySelector('[data-icon="down"], [data-icon="chevron-down"]');
      const boton = bajar?.closest('button, [role="button"]');
      if (visible(boton)) boton.click();
      const scroll = scrollMensajes();
      if (scroll) scroll.scrollTop = getComputedStyle(scroll).flexDirection === "column-reverse" ? 0 : scroll.scrollHeight;
      await dormir(250);
      const actual = ultimoMensaje();
      const firma = actual?.id + "|" + actual?.texto;
      estable = alFinal() && firma === anterior ? estable + 1 : 0;
      anterior = firma;
      if (estable >= 4) return actual;
    }
    throw new Error("No se pudo verificar el final de la conversación.");
  }
  function validarAviso(mensaje) {
    if (!mensaje?.saliente || !mensaje.id || !alFinal() ||
        !normalizar(mensaje.texto).startsWith(CONFIG.prefijo)) {
      throw new Error("El último mensaje no es un aviso saliente de MEDPLAY verificable.");
    }
    if (mensaje.id.includes("@g.us") || mensaje.id.includes("@broadcast")) {
      throw new Error("Se omiten grupos y listas de difusión.");
    }
    registro = cargarRegistro();
    if (registro[mensaje.id]) throw new Error("Este aviso ya tiene un envío o intento registrado.");
  }
  function sigueIgual(oferta, exigirFinal = true) {
    const ultimo = ultimoMensaje();
    return cabeceraCorrecta(oferta.chat) && (!exigirFinal || alFinal()) && ultimo?.saliente &&
      ultimo.id === oferta.id && ultimo.texto === oferta.original;
  }
  // Leer BR, párrafos y emojis convertidos a IMG, sin perder saltos ni el emoji.
  function textoConSaltos(nodo) {
    if (!nodo) return "";
    if (nodo.nodeType === 3) return nodo.nodeValue || "";
    if (nodo.nodeName === "BR") return "\n";
    if (nodo.nodeName === "IMG") return nodo.getAttribute("alt") || nodo.getAttribute("data-plain-text") || "";
    if (!nodo.childNodes) return nodo.innerText || nodo.textContent || "";
    let texto = "";
    for (const hijo of nodo.childNodes) {
      const bloque = /^(DIV|P|LI|UL|OL)$/.test(hijo.nodeName || "");
      if (bloque && texto && !texto.endsWith("\n")) texto += "\n";
      texto += textoConSaltos(hijo);
      if (bloque && !texto.endsWith("\n")) texto += "\n";
    }
    return texto;
  }
  function normalizarFormato(texto) {
    return String(texto).replace(/\r/g, "").replace(/\uFE0F/g, "")
      .split("\n").map(normalizar).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function normalizarEnviado(texto) {
    // WhatsApp convierte la viñeta en una lista HTML (LI sin carácter de viñeta)
    // o en un punto medio. Solo ignorar esos marcadores al inicio de las líneas.
    return normalizar(normalizarFormato(texto)
      .replace(/^[ \t]*[•·▪●-][ \t]+/gm, ""));
  }
  function htmlOferta(texto) {
    // Escapar contenido antes de usar insertHTML. Solo BR es marcado generado.
    const escapado = String(texto).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    return "<div>" + escapado.replace(/\r/g, "").replace(/\n/g, "<br>") + "</div>";
  }
  function cursorAlFinal(caja) {
    caja.focus();
    const rango = document.createRange();
    rango.selectNodeContents(caja);
    rango.collapse(false);
    const seleccion = window.getSelection();
    seleccion.removeAllRanges();
    seleccion.addRange(rango);
  }
  async function escribirOferta(caja, oferta) {
    const comprobarEditor = () => {
      comprobarParada();
      if (!cabeceraCorrecta(oferta.chat) || !caja.isConnected) throw new Error("Cambió el chat durante la escritura.");
    };
    comprobarEditor();
    if (normalizar(textoConSaltos(caja))) throw new Error("Borra el borrador incompleto antes de reintentar; no se sobrescribe.");
    cursorAlFinal(caja);
    let metodo = "paste";
    let pegadoInterceptado = false;
    let errorPegado = "";
    // Un evento sintético no pega por defecto: funciona si el editor maneja
    // paste. Se comprueba el contenido; dispatchEvent por sí solo no es éxito.
    // https://developer.mozilla.org/en-US/docs/Web/API/Element/paste_event
    try {
      const datos = new DataTransfer();
      datos.setData("text/plain", oferta.texto);
      const evento = new ClipboardEvent("paste", {
        clipboardData: datos, bubbles: true, cancelable: true, composed: true
      });
      caja.dispatchEvent(evento);
      pegadoInterceptado = evento.defaultPrevented;
    } catch (error) { errorPegado = error.message; }
    await dormir(700);
    comprobarEditor();
    // Segundo método solo si el primero no fue interceptado y no dejó texto.
    // Una inserción incompleta nunca se acumula con otro intento.
    if (!pegadoInterceptado && !normalizar(textoConSaltos(caja))) {
      metodo = "insertHTML";
      cursorAlFinal(caja);
      document.execCommand("insertHTML", false, htmlOferta(oferta.texto));
      await dormir(700);
      comprobarEditor();
    }
    const escrito = textoConSaltos(caja);
    if (normalizarFormato(escrito) !== normalizarFormato(oferta.texto)) {
      control.ultimoErrorEditor = {metodo, pegadoInterceptado, errorPegado, esperado: oferta.texto, leido: escrito};
      console.error("[MEDPLAY] Diagnóstico de pegado:", JSON.stringify(control.ultimoErrorEditor, null, 2));
      throw new Error("No se verificó el pegado completo (" + metodo + "). No se envió. Revisa MEDPLAY_OFERTAS.ultimoErrorEditor.");
    }
    control.metodoEditor = metodo;
    informar("Texto completo y saltos verificados: " + oferta.chat);
  }
  async function verificarAntesDeEnviar(oferta) {
    // Al crecer el editor se reduce el área del historial. Reposicionarlo antes
    // de comprobar el final evita confundir un cambio de tamaño con otro mensaje.
    for (let intento = 0; intento < 8; intento++) {
      comprobarParada();
      if (!sigueIgual(oferta, false)) throw new Error("Cambió el chat o llegó otro mensaje antes de enviar.");
      const scroll = scrollMensajes();
      if (scroll) scroll.scrollTop = getComputedStyle(scroll).flexDirection === "column-reverse" ? 0 : scroll.scrollHeight;
      await dormir(150);
      if (sigueIgual(oferta)) return;
    }
    throw new Error("No se pudo confirmar el final del chat después de escribir.");
  }
  function editorActualVacio() {
    // Volver a consultar: el editor anterior puede ser reemplazado al enviar.
    const cajas = [...(principal()?.querySelectorAll('footer [contenteditable="true"][role="textbox"]') || [])].filter(visible);
    return cajas.length === 1 && !normalizar(textoConSaltos(cajas[0]));
  }
  function firmaMensaje(mensaje) {
    return JSON.stringify([mensaje.id || mensaje.metadata || "", !!mensaje.saliente,
      normalizarEnviado(mensaje.textoConfirmacion ?? mensaje.texto)]);
  }
  function ofertaNuevaVisible(oferta, firmasAntes, mensajes) {
    const indiceAviso = mensajes.findIndex(m => m.id === oferta.id && m.texto === oferta.original);
    const esperado = normalizarEnviado(oferta.texto);
    return mensajes.some((mensaje, indice) => mensaje.saliente &&
      normalizarEnviado(mensaje.textoConfirmacion ?? mensaje.texto) === esperado &&
      // La referencia DOM puede reutilizarse. La novedad se verifica por posición
      // después del aviso original o por una identidad/contenido nuevos.
      ((indiceAviso >= 0 && indice > indiceAviso) || !firmasAntes.has(firmaMensaje(mensaje))));
  }
  async function confirmarEnvio(oferta, firmasAntes) {
    try {
      await esperar(() => cabeceraCorrecta(oferta.chat) && editorActualVacio() &&
        ofertaNuevaVisible(oferta, firmasAntes, elementosMensaje().map(leerMensaje)), CONFIG.confirmacionEnvioMs);
      guardar(oferta.id, "aparece_en_chat");
      informar("Oferta enviada: " + oferta.chat + " · total: " + dinero(oferta.total));
      return { confirmado: true };
    } catch (error) {
      comprobarParada();
      if (error.codigo !== "ESPERA_AGOTADA") throw error;
      if (!cabeceraCorrecta(oferta.chat) || !editorActualVacio()) {
        throw new Error("Se pulsó Enviar, pero cambió el chat o quedó texto en el editor. El intento quedó registrado; no se reenviará automáticamente.");
      }
      // Editor vacío tras un único clic, pero sin evidencia suficiente de la
      // burbuja: conservar el intento, NO contarlo como éxito y seguir el lote.
      guardar(oferta.id, "sin_confirmar");
      console.warn("[MEDPLAY] Revisar envío:", oferta.chat, "Editor vacío, sin confirmación de la oferta. No se reintentará.");
      informar("Envío por revisar: " + oferta.chat + ". Continuando con el siguiente.");
      return { confirmado: false };
    }
  }
  async function enviar(oferta) {
    if (CONFIG.chatsExcluidos.some(chat => normalizar(chat).toLowerCase() === normalizar(oferta.chat).toLowerCase())) {
      throw new Error("Este contacto está excluido de las ofertas.");
    }
    try {
      const mensaje = await abrir(oferta.chat);
      validarAviso(mensaje);
      if (!sigueIgual(oferta)) throw new Error("El último mensaje cambió desde la revisión.");
    } catch (error) {
      // Antes de escribir es seguro omitir un aviso que ya cambió o se envió.
      error.omitirSinEnvio = true;
      throw error;
    }
    const cajas = [...principal().querySelectorAll('footer [contenteditable="true"][role="textbox"]')].filter(visible);
    if (cajas.length !== 1) throw new Error("No se identificó una única caja de mensaje.");
    const caja = cajas[0];
    if (normalizar(textoConSaltos(caja))) throw new Error("El chat tiene un borrador; no se sobrescribe.");
    comprobarParada();
    informar("Escribiendo oferta: " + oferta.chat + " · total: " + dinero(oferta.total));
    await escribirOferta(caja, oferta);
    await verificarAntesDeEnviar(oferta);
    const icono = principal().querySelector('footer [data-icon="send"], footer [data-icon="wds-ic-send-filled"]');
    const boton = icono?.closest('button, [role="button"]') ||
      principal().querySelector('footer button[aria-label="Enviar"], footer button[aria-label="Send"]');
    if (!visible(boton) || boton.disabled || boton.getAttribute("aria-disabled") === "true") {
      throw new Error("No se encontró un botón de envío habilitado. Revisa el borrador.");
    }
    comprobarParada();
    if (!sigueIgual(oferta)) throw new Error("El último mensaje cambió antes de enviar.");
    if (normalizarFormato(textoConSaltos(caja)) !== normalizarFormato(oferta.texto)) {
      throw new Error("El borrador cambió antes de enviar.");
    }
    guardar(oferta.id, "intento");
    const firmasAntes = new Set(elementosMensaje().map(leerMensaje).map(firmaMensaje));
    informar("Enviando oferta: " + oferta.chat);
    boton.click();
    return await confirmarEnvio(oferta, firmasAntes);
    // Verifica que apareció como saliente; no afirma entrega al destinatario.
  }

  try {
    if (location.hostname !== "web.whatsapp.com") throw new Error("Ejecuta el script en WhatsApp Web.");
    panel = document.querySelector("#pane-side");
    if (!panel) throw new Error("Abre WhatsApp Web y selecciona Todos los chats.");
    control.diagnostico = () => {
      const datos = { version: 7, fase: control.fase, filasVisibles: filas().length,
        candidatos: control.candidatos, ofertas: control.ofertas.length,
        resultados: control.resultados,
        visibles: filas().map(fila => ({ chat: tituloFila(fila), candidato: coincideVista(fila) })) };
      console.log("[MEDPLAY] Diagnóstico", JSON.stringify(datos, null, 2));
      return datos;
    };
    control.probarChatAbierto = () => {
      const raiz = principal();
      const mensaje = ultimoMensaje();
      const datos = {
        version: 7, panelReconocido: !!raiz,
        titulos: [...(raiz?.querySelectorAll('header [title], header [dir="auto"], [data-testid*="conversation-info-header"]') || [])]
          .map(el => normalizar(el.getAttribute("title") || el.textContent)).filter(Boolean),
        mensajesReconocidos: elementosMensaje().length,
        ultimoMensajeConId: !!mensaje?.id,
        identificadorNativo: !!mensaje?.idNativo,
        tieneFechaYRemitente: !!mensaje?.metadata,
        ultimoMensajeSaliente: !!mensaje?.saliente,
        iniciaConMEDPLAY: normalizar(mensaje?.texto).startsWith(CONFIG.prefijo),
        longitudTexto: mensaje?.texto.length || 0,
        finalVerificado: !!alFinal()
      };
      try {
        if (!mensaje) throw new Error("No se reconocieron mensajes.");
        const servicios = leerServicios(mensaje.texto);
        datos.servicios = servicios;
        datos.oferta = crearOferta(servicios);
      } catch (error) { datos.errorLectura = error.message; }
      console.log("[MEDPLAY] Prueba del chat abierto (no envía)", JSON.stringify(datos, null, 2));
      return datos;
    };
    mostrarEstado();
    registro = cargarRegistro();
    // Comprobar persistencia antes de empezar cualquier envío.
    localStorage.setItem(CONFIG.registro, JSON.stringify(registro));
    const nombres = new Set();
    const reutilizar = revisionAnterior?.version >= 5 && Array.isArray(revisionAnterior.ofertas) && revisionAnterior.ofertas.length > 0;
    if (reutilizar) {
      // Recalcular importes desde el aviso, sin confiar en un total almacenado.
      control.ofertas = recuperarRevision(revisionAnterior, registro);
      for (const oferta of control.ofertas) nombres.add(oferta.chat);
      control.candidatos = [...nombres];
      informar("Revisión anterior recuperada: " + control.ofertas.length + " ofertas. Se revalidará cada chat antes de enviar.");
    } else {
    informar("Buscando avisos de renovación. Primero termina el recorrido; después abre los candidatos.");
    await recorrer(lista => {
      for (const fila of lista) {
        const nombre = tituloFila(fila);
        const excluido = CONFIG.chatsExcluidos.some(chat => normalizar(chat).toLowerCase() === normalizar(nombre).toLowerCase());
        if (coincideVista(fila) && nombre && !nombres.has(nombre) && !excluido) {
          nombres.add(nombre);
          control.candidatos.push(nombre);
          informar("Detectado: " + nombre + " · candidatos: " + nombres.size);
        }
      }
      return null;
    }, true);
    informar("Recorrido terminado. Revisando " + nombres.size + " chats candidatos.");
    const ids = new Set();
    for (const chat of nombres) {
      comprobarParada();
      try {
        const mensaje = await abrir(chat);
        validarAviso(mensaje);
        if (ids.has(mensaje.id)) continue;
        const servicios = leerServicios(mensaje.texto);
        ids.add(mensaje.id);
        control.ofertas.push({ chat, id: mensaje.id, original: mensaje.texto,
          servicios, texto: crearOferta(servicios),
          total: servicios.reduce((suma, s) => suma + s.oferta, 0) });
        informar("Oferta preparada: " + chat + " · total: " + dinero(control.ofertas.at(-1).total));
      } catch (error) {
        control.resultados.push({ chat, estado: "Omitido", detalle: error.message });
        console.warn("[MEDPLAY] Omitido:", chat, error.message);
      }
    }
    }
    comprobarParada();
    console.table(control.ofertas.map(o => ({ Chat: o.chat,
      Servicios: o.servicios.map(s => s.nombre + ": " + dinero(s.oferta)).join(" | "),
      Total: dinero(o.total) })));
    for (const oferta of control.ofertas) console.log("OFERTA PARA " + oferta.chat + "\n" + oferta.texto);
    if (!control.ofertas.length) {
      informar("Finalizado sin ofertas · candidatos: " + nombres.size + " · omitidos: " + control.resultados.length);
      alert("No se encontraron ofertas verificables.\nCandidatos detectados: " + nombres.size +
        "\n\n" + control.resultados.slice(0, 5).map(r => r.chat + ": " + r.detalle).join("\n") +
        "\n\nPara ver el diagnóstico completo: MEDPLAY_OFERTAS.diagnostico()");
      return;
    }
    informar("Listas para revisar: " + control.ofertas.length + " ofertas. Esperando confirmación.");
    const aprobar = confirm("Se prepararon " + control.ofertas.length + " ofertas.\n\n" +
      "Revisa los servicios, precios y textos en la consola.\n" +
      "Descuento: $2.000 POR SERVICIO. Cada mensaje incluye el total.\n\n" +
      "Aceptar: enviar las ofertas. Cancelar: terminar sin enviar.\n" +
      "No interactúes con WhatsApp mientras se ejecuta.");
    if (!aprobar) { informar("Revisión terminada. Cancelaste el envío."); return; }
    let enviadas = 0;
    let porRevisar = 0;
    for (const oferta of control.ofertas) {
      comprobarParada();
      try {
        const resultado = await enviar(oferta);
        if (resultado.confirmado) enviadas++;
        else porRevisar++;
        control.resultados.push({ chat: oferta.chat,
          estado: resultado.confirmado ? "Oferta visible como saliente" : "Envío por revisar; no se reintentará",
          detalle: dinero(oferta.total) });
        await dormir(CONFIG.pausaEntreEnviosMs);
      } catch (error) {
        comprobarParada();
        if (error.omitirSinEnvio) {
          control.resultados.push({ chat: oferta.chat, estado: "Omitido", detalle: error.message });
          console.warn("[MEDPLAY] Omitido antes de escribir:", oferta.chat, error.message);
          continue;
        }
        control.resultados.push({ chat: oferta.chat, estado: "Detenido", detalle: error.message });
        // Los envíos inciertos con editor vacío ya se registran por separado.
        // Detener cuando hay un borrador, cambio de chat u otro fallo real.
        throw error;
      }
    }
    informar("Proceso terminado · confirmadas: " + enviadas + " · por revisar: " + porRevisar);
    alert("Proceso terminado. Ofertas visibles como salientes: " + enviadas +
      ".\nEnvíos por revisar: " + porRevisar + ".\nRevisa los resultados y el estado de entrega en WhatsApp.");
  } catch (error) {
    informar("Detenido: " + error.message);
    console.error("[MEDPLAY]", error);
    alert("MEDPLAY se detuvo: " + error.message + "\nRevisa la consola y el chat activo.");
  } finally {
    control.ejecutando = false;
    const botonEstado = document.querySelector("#medplay-ofertas-estado button");
    if (botonEstado) botonEstado.textContent = "Cerrar estado";
    console.table(control.resultados);
    console.log("Revisión y resultados disponibles en MEDPLAY_OFERTAS.");
  }
})();
