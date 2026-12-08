
(async function crearContactosClientes() {
  "use strict";

  const CONFIG = {
    prefijo: "Cliente ",
    pausaMs: 350,
    maxPasos: 3000,
    archivo: "Clientes_WhatsApp_Business.vcf"
  };

  const dormir = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

  const contactos = new Map();

  // 1. Buscar panel de conversaciones
  const panel = document.querySelector("#pane-side");

  if (!panel) {
    alert("Abre WhatsApp Web y selecciona Todos los chats.");
    return;
  }

  // 2. Encontrar contenedor desplazable
  const candidatos = [
    panel,
    ...panel.querySelectorAll("*")
  ];

  const desplazables = candidatos.filter(el =>
    el.scrollHeight > el.clientHeight + 100 &&
    el.clientHeight > 100
  );

  const scroll = desplazables.sort((a, b) =>
    (b.scrollHeight - b.clientHeight) -
    (a.scrollHeight - a.clientHeight)
  )[0];

  if (!scroll) {
    alert("No se encontró la lista desplazable de chats.");
    return;
  }

  // 3. Detectar número o usuario
  function detectarIdentificador(texto) {
    if (!texto) return null;

    const valor = texto.trim();

    // Número telefónico internacional
    if (/^\+[\d\s().-]+$/.test(valor)) {
      const numero = valor.replace(/\D/g, "");

      if (numero.length >= 8 && numero.length <= 15) {
        return {
          clave: "tel:" + numero,
          nombre: CONFIG.prefijo + numero,
          telefono: "+" + numero,
          usuario: null
        };
      }
    }

    // Usuario visible de WhatsApp
    if (/^@[a-zA-Z0-9._]{3,}$/.test(valor)) {
      return {
        clave: "usr:" + valor.toLowerCase(),
        nombre: CONFIG.prefijo + valor,
        telefono: null,
        usuario: valor
      };
    }

    return null;
  }

  // 4. Examinar chats actualmente visibles
  function analizarChats() {
    const filas = panel.querySelectorAll('[role="row"]');

    for (const fila of filas) {
      const titulos = [
        ...fila.querySelectorAll('span[dir="auto"][title]')
      ];

      if (titulos.length === 0) continue;

      // El primer título suele ser el nombre del chat
      const titulo = titulos[0].getAttribute("title");

      const contacto = detectarIdentificador(titulo);

      if (!contacto) continue;

      if (!contactos.has(contacto.clave)) {
        contactos.set(contacto.clave, contacto);

        console.log(
          "Encontrado:",
          contacto.nombre
        );
      }
    }
  }

  // 5. Recorrer lista
  console.log("Iniciando búsqueda de clientes...");

  scroll.scrollTop = 0;
  await dormir(700);

  let sinMovimiento = 0;

  for (let paso = 0; paso < CONFIG.maxPasos; paso++) {
    analizarChats();

    const antes = scroll.scrollTop;

    const avance = Math.max(
      200,
      Math.floor(scroll.clientHeight * 0.7)
    );

    scroll.scrollTop = Math.min(
      antes + avance,
      scroll.scrollHeight - scroll.clientHeight
    );

    await dormir(CONFIG.pausaMs);

    analizarChats();

    if (Math.abs(scroll.scrollTop - antes) < 2) {
      sinMovimiento++;
    } else {
      sinMovimiento = 0;
    }

    if (paso % 20 === 0) {
      console.log(
        "Paso:", paso,
        "Contactos encontrados:", contactos.size
      );
    }

    if (sinMovimiento >= 8) break;
  }

  analizarChats();

  // 6. Mostrar resultados
  const resultado = [...contactos.values()];

  console.table(
    resultado.map(c => ({
      Nombre: c.nombre,
      Telefono: c.telefono || "",
      Usuario: c.usuario || ""
    }))
  );

  if (resultado.length === 0) {
    alert(
      "No se detectaron números o usuarios visibles.\n" +
      "Comprueba que los chats estén cargados."
    );
    return;
  }

  const numeros = resultado.filter(c => c.telefono).length;
  const usuarios = resultado.filter(c => c.usuario).length;

  const aceptar = confirm(
    "RESULTADO DEL ESCANEO\n\n" +
    "Números: " + numeros + "\n" +
    "Usuarios: " + usuarios + "\n" +
    "Total: " + resultado.length + "\n\n" +
    "¿Crear el archivo de contactos?"
  );

  if (!aceptar) return;

  // 7. Escapar caracteres para vCard
  function escapar(texto) {
    return String(texto)
      .replace(/\\/g, "\\\\")
      .replace(/\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  // 8. Crear tarjetas
  const tarjetas = resultado.map(c => {
    const lineas = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:" + escapar(c.nombre),
      "N:" + escapar(c.nombre) + ";;;;"
    ];

    if (c.telefono) {
      lineas.push(
        "TEL;TYPE=CELL:" + c.telefono
      );
    }

    if (c.usuario) {
      lineas.push(
        "NICKNAME:" + escapar(c.usuario)
      );
      lineas.push(
        "NOTE:" + escapar(
          "Usuario de WhatsApp: " + c.usuario
        )
      );
    }

    lineas.push("END:VCARD");

    return lineas.join("\r\n");
  });

  // 9. Descargar un único archivo
  const contenido = tarjetas.join("\r\n") + "\r\n";

  const archivo = new Blob(
    [contenido],
    { type: "text/vcard;charset=utf-8" }
  );

  const url = URL.createObjectURL(archivo);

  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = CONFIG.archivo;

  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();

  setTimeout(() => URL.revokeObjectURL(url), 3000);

  // Restaurar posición de la lista
  scroll.scrollTop = 0;

  console.log("Proceso completado.");

  alert(
    "Archivo generado correctamente.\n\n" +
    "Contactos: " + resultado.length + "\n" +
    "Números: " + numeros + "\n" +
    "Usuarios: " + usuarios + "\n\n" +
    "Archivo: " + CONFIG.archivo
  );
})();
