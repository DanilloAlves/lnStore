/**
 * Gera o script compacto (bookmarklet) que roda na página aberta da Shopee,
 * AliExpress, Alibaba, Banggood ou qualquer loja no navegador do gestor,
 * captura Título, Preço, Foto em alta resolução, Descrição e Link,
 * e abre o /admin da LNStore com tudo 100% preenchido em 1 clique.
 */
export function buildLNStoreBookmarklet(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const adminUrl = `${cleanOrigin}/admin`;

  // Código minificado e seguro para executar no contexto da página do produto
  const script = `(function(){try{
var q=function(s){return document.querySelector(s)};
var gm=function(a,v){var e=q('meta['+a+'="'+v+'"]');return e&&e.content?e.content.trim():''};
var clean=function(s){return String(s||'').replace(/\\s+/g,' ').replace(/\\s*[|\\-]\\s*(Shopee Brasil|AliExpress|Alibaba\\.com|Banggood).*$/i,'').replace(/^Compre\\s+/i,'').trim()};
var ld={};
try{document.querySelectorAll('script[type="application/ld+json"]').forEach(function(sc){try{var j=JSON.parse(sc.textContent||'');var arr=Array.isArray(j)?j:[j];arr.forEach(function(o){if(o&&String(o['@type']||'').toLowerCase().indexOf('product')>-1){var of=Array.isArray(o.offers)?o.offers[0]:o.offers;var im=Array.isArray(o.image)?o.image[0]:o.image;if(im&&typeof im==='object')im=im.url||'';var pr=of&&(of.price||of.lowPrice||of.highPrice)||o.price;ld={t:o.name,d:o.description,i:typeof im==='string'?im:'',p:pr};}})}catch(e){}})}catch(e){}
var h1=q('h1')?q('h1').innerText:'';
var title=clean(h1||ld.t||gm('property','og:title')||document.title).slice(0,140);
var price='';
if(ld.p){var lp=Number(String(ld.p).replace(',','.'));if(lp>0)price=lp.toFixed(2);}
if(!price){var mp=gm('property','product:price:amount')||gm('property','og:price:amount');if(mp){var mn=Number(mp.replace(/[^0-9.,]/g,'').replace(',','.'));if(mn>0)price=mn.toFixed(2);}}
if(!price){
var cands=[];
document.querySelectorAll('div,span,p,strong,b').forEach(function(el){
if(el.children.length>2)return;
var tx=(el.innerText||'').trim();
if(!tx||tx.length>45||tx.indexOf('R$')<0)return;
if(/x\\s*de\\s*R\\$|parcel|frete|cupom|off|desconto|economiz|juros/i.test(tx))return;
var st=getComputedStyle(el);
if(st.textDecorationLine&&st.textDecorationLine.indexOf('line-through')>-1)return;
var r=el.getBoundingClientRect();
if(r.width===0||r.height===0||r.top<0||r.top>1150)return;
var m=tx.match(/R\\$\\s*(\\d{1,4}(?:\\.\\d{3})*,\\d{2}|\\d{1,4})/);
if(m&&m[1]){
var val=Number(m[1].replace(/\\./g,'').replace(',','.'));
if(val>=1&&val<=50000){
var fs=parseFloat(st.fontSize)||12;
cands.push({v:val,score:fs*10-(r.top/25)});
}
}
});
cands.sort(function(a,b){return b.score-a.score});
if(cands[0])price=cands[0].v.toFixed(2);
}
var imgs=[];
document.querySelectorAll('img').forEach(function(im){
var src=im.currentSrc||im.src||im.getAttribute('data-src')||'';
if(!src||src.indexOf('http')!==0||/sprite|icon|logo|avatar|badge|flag|rating|star|play/i.test(src))return;
var r=im.getBoundingClientRect();
var w=Math.max(r.width,im.naturalWidth||0),h=Math.max(r.height,im.naturalHeight||0);
if(w<180||h<180||r.top>1100)return;
var bonus=/susercontent\\.com\\/file\\/|alicdn\\.com\\/kf\\/|staticbg\\.com|shopee\\.com\\.br\\/file\\//i.test(src)?500000:0;
imgs.push({s:src.replace(/@resize_[^/?#]+/i,'').replace(/_tn(?=(\\.[a-z]+)?$)/i,''),a:w*h+bonus-(Math.max(0,r.top)*80)});
});
imgs.sort(function(a,b){return b.a-a.a});
var image=(imgs[0]&&imgs[0].s)||ld.i||gm('property','og:image:secure_url')||gm('property','og:image')||'';
var desc=clean(ld.d||gm('property','og:description')||gm('name','description')||'').slice(0,260);
var payload=encodeURIComponent(JSON.stringify({t:title,p:price,i:image,d:desc,u:location.href}));
window.open('${adminUrl}?captura=1#lnimport='+payload,'_blank');
}catch(e){alert('Erro ao capturar produto: '+e.message);}})();`;

  return `javascript:${script.replace(/\r?\n/g, "")}`;
}

export interface CapturedProductPayload {
  t?: string;
  p?: string;
  i?: string;
  d?: string;
  u?: string;
}

export function guessBeautyOrStoreCategory(title: string): string {
  const t = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (/(cilios|sobrancelha|lash|eyelash|eyebrow|pinca|henna|curvex|espelho led|maquiagem|delineador|rimel|paleta)/.test(t)) {
    return "Cílios & Sobrancelhas";
  }
  if (/(unha|manicure|pedicure|esmalte|nail|cabine uv|cabine led|polygel|lixa eletrica|cuticula)/.test(t)) {
    return "Unhas & Manicure";
  }
  if (/(vestido|macacao|macaquinho|blusa|camisa|camiseta|calca|saia|short|bermuda|bolsa|mochila|carteira|sapato|sandalia|tenis|chinelo|bota|brinco|colar|pulseira|anel|oculos|biquini|conjunto feminino|cropped|jaqueta|casaco|moletom|plus size|frente unica|madrinha|roupa|meia|bone)/.test(t)) {
    return "Moda & Acessórios";
  }
  if (/(skincare|pele|facial|serum|limpeza de pele|dermaplaning|hidratante|protetor solar|mascara facial|beauty|cosmetic|creme|shampoo|condicionador|cabelo|chapinha|secador|escova secadora|perfume|batom|gloss|base liquida|po compacto|blush|depilador)/.test(t)) {
    return "Beleza & Skincare";
  }
  if (/(\bspa\b|ventosa|massagem|massageador|aromaterapia|difusor|oleo essencial|relaxante|escalda pes|pistola massageadora)/.test(t)) {
    return "Bem-Estar & Spa";
  }
  if (/(creatina|whey|proteina|suplemento|academia|treino|fitness|esporte|musculacao|halter|colchonete|corda pular|bicicleta|corrida|garrafa academia|squeeze)/.test(t)) {
    return "Esporte & Bem-Estar";
  }
  if (/(carro|veicular|automotivo|moto|capacete|pneu|painel|volante|\bcar\b|vehicle|farol)/.test(t)) {
    return "Automotivo";
  }
  if (/(lavadora|compressor|inflador|parafusadeira|furadeira|ferramenta|garagem|chave|alicate|serra|martelo|trena)/.test(t)) {
    return "Ferramentas & Garagem";
  }
  if (/(luminaria|\bled\b|lampada|sensor|abajur|\bluz\b|ring light|fita led|refletor|lanterna)/.test(t)) {
    return "Iluminação & Smart Home";
  }
  if (/(notebook|laptop|celular|smartphone|iphone|samsung|xiaomi|tablet|usb|hub|teclado|mouse|escritorio|mesa|cabo|carregador|power bank|suporte celular|fone|bluetooth|caixa de som|smartwatch|relogio inteligente|headset|microfone|webcam|impressora|tv box|roteador|ssd|pendrive|gamer)/.test(t)) {
    return "Tech & Escritório";
  }
  if (/(processador|alho|azeite|borrifador|seladora|cozinha|panela|frigideira|faca|liquidificador|air fryer|airfryer|cafeteira|chaleira|batedeira|copo termico|garrafa termica|marmita|pote hermetico|talher|escorredor|sanduicheira)/.test(t)) {
    return "Cozinha Prática";
  }
  if (/(\bpet\b|\bpets\b|cachorro|gato|racao|tira pelos|coleira|arranhador|comedouro|\bdog\b|\bcat\b)/.test(t)) {
    return "Pet Shop";
  }
  if (/(organizador|caixa organizadora|cabide|prateleira|cesto|tapete|cortina|lencol|edredom|travesseiro|toalha|banheiro|limpeza|mop|aspirador|varal|decoracao|vaso|espelho|almofada)/.test(t)) {
    return "Casa & Organização";
  }
  return "Variedades & Ofertas";
}
