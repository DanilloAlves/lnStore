// === CONFIGURAÇÕES DA SUA LOJA ===
const CONFIG = {
  whatsapp: "5581999999999", // Troque pelo seu número com DDD (somente números)
  chavePix: "suachavepix@dominio.com.br", // Sua chave Pix real
  usarApiCJ: false, // Mude para true quando configurar a variável CJ_ACCESS_TOKEN na Vercel
  apiEndpoint: "/api/produtos"
};

// Catálogo inicial para validação rápida no Facebook Marketplace
const PRODUTOS_LOCAIS = [
  {
    sku: "SUP-VACUO-360",
    categoria: "Automotivo",
    titulo: "Suporte Magnético Veicular a Vácuo (Liga de Zinco)",
    descricao: "Trava mecânica a vácuo com rotação 360°. Fixa firme no painel ou vidro sem cola permanente.",
    precoVenda: 59.90,
    imagem: "https://via.placeholder.com/600x450?text=Suporte+Magnetico+a+Vacuo"
  },
  {
    sku: "LAV-PORT-BAT",
    categoria: "Ferramentas & Garagem",
    titulo: "Pistola Lavadora de Alta Pressão Portátil a Bateria",
    descricao: "Puxa água direto de um balde ou garrafa PET. Ideal para lavar carro, moto ou ar-condicionado sem tomada.",
    precoVenda: 189.90,
    imagem: "https://via.placeholder.com/600x450?text=Lavadora+Portatil+Bateria"
  },
  {
    sku: "ORG-GIR-KIT2",
    categoria: "Casa & Organização",
    titulo: "Kit 2 Organizadores Giratórios 360° Transparentes",
    descricao: "Acesso rápido para temperos, potes e garrafas em geladeiras e armários sem bagunça.",
    precoVenda: 69.90,
    imagem: "https://via.placeholder.com/600x450?text=Organizador+Giratorio+360"
  }
];

function formatarBRL(valor) {
  return Number(valor).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

function linkWhatsApp(mensagem) {
  return `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(mensagem)}`;
}

async function carregarProdutos() {
  const statusEl = document.getElementById("status-fonte");

  if (CONFIG.usarApiCJ) {
    try {
      const resp = await fetch(CONFIG.apiEndpoint);
      if (!resp.ok) throw new Error("API indisponível");
      const data = await resp.json();
      if (data.produtos && data.produtos.length > 0) {
        statusEl.textContent = "Sincronizado com CJ Dropshipping";
        renderizarVitrine(data.produtos);
        return;
      }
    } catch (err) {
      console.warn("Usando catálogo local como fallback:", err.message);
    }
  }

  statusEl.textContent = "Catálogo de Validação";
  renderizarVitrine(PRODUTOS_LOCAIS);
}

function renderizarVitrine(produtos) {
  const container = document.getElementById("lista-produtos");
  container.innerHTML = "";

  produtos.forEach((prod) => {
    const precoFormatado = formatarBRL(prod.precoVenda);
    const msgWhats = `Olá! Tenho interesse no produto *${prod.titulo}* (Cód: ${prod.sku}) por ${precoFormatado}. Como faço para encomendar?`;

    const card = document.createElement("article");
    card.className = "card";
    card.innerHTML = `
      <img class="card-img" src="${prod.imagem}" alt="${prod.titulo}" loading="lazy" />
      <div class="card-body">
        <span class="card-categoria">${prod.categoria || "Importado"}</span>
        <h4 class="card-title">${prod.titulo}</h4>
        <p class="card-desc">${prod.descricao || "Produto importado sob encomenda com código de rastreio completo."}</p>
        <div class="card-price">${precoFormatado}</div>
        <div class="card-prazo">Entrega estimada: 12 a 25 dias • Impostos inclusos</div>
        <div class="card-actions">
          <button class="btn-pix" data-sku="${prod.sku}">Comprar via Pix</button>
          <a class="btn-whatsapp" href="${linkWhatsApp(msgWhats)}" target="_blank" rel="noopener">
            Chamar no WhatsApp
          </a>
        </div>
      </div>
    `;

    card.querySelector(".btn-pix").addEventListener("click", () => abrirModalPix(prod));
    container.appendChild(card);
  });
}

// Lógica do Modal Pix
const modal = document.getElementById("modal-pedido");
const chavePixInput = document.getElementById("chave-pix-input");
const feedback = document.getElementById("pix-feedback");

function abrirModalPix(prod) {
  const precoFormatado = formatarBRL(prod.precoVenda);
  document.getElementById("modal-titulo").textContent = prod.titulo;
  document.getElementById("modal-preco").textContent = precoFormatado;
  chavePixInput.value = CONFIG.chavePix;
  feedback.textContent = "";

  const msgComprovante =
    `Olá! Acabei de fazer o Pix para o pedido:\n` +
    `• Produto: ${prod.titulo} (${prod.sku})\n` +
    `• Valor: ${precoFormatado}\n\n` +
    `Vou enviar o comprovante e meus dados (nome, endereço, CEP e CPF) para o envio.`;

  document.getElementById("btn-confirmar-whats").href = linkWhatsApp(msgComprovante);
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
}

document.getElementById("btn-fechar-modal").addEventListener("click", () => {
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
});

document.getElementById("btn-copiar-pix").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(chavePixInput.value);
    feedback.textContent = "Chave Pix copiada!";
  } catch {
    chavePixInput.select();
    document.execCommand("copy");
    feedback.textContent = "Chave Pix copiada!";
  }
});

modal.addEventListener("click", (e) => {
  if (e.target === modal) {
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
  }
});

carregarProdutos();