// IMPORTANTE: el ticket se arma con textContent; con innerHTML/document.write un nombre de producto podria ejecutar codigo.
const TICKET_DEFAULTS = {
  businessName: 'Mi negocio',
  subtitle: 'Sistema de venta e inventario',
  address: 'Direccion del negocio',
  phone: 'Telefono del negocio',
  rfc: '',
  footer: 'Gracias por su compra.',
  showRfc: false,
  showTimestamp: true
};

function ticketText(saleResponse, config, money) {
  const sale = saleResponse.sale;
  const lines = (saleResponse.items || [])
    .map((item) => `${item.quantity} x ${item.name}\n    ${money(item.unit_price)}  ${money(item.subtotal)}`)
    .join('\n');
  return [
    String(config.businessName).toUpperCase(),
    config.subtitle,
    config.address,
    `Tel: ${config.phone}`,
    config.showRfc && config.rfc ? `RFC: ${config.rfc}` : null,
    '------------------------------',
    `Venta: ${sale.sale_number}`,
    config.showTimestamp ? `Fecha: ${new Date(sale.created_at).toLocaleString('es-MX')}` : null,
    `Cajero: ${sale.user}`,
    '------------------------------',
    '',
    lines,
    '',
    '------------------------------',
    `Subtotal: ${money(sale.subtotal ?? sale.total)}`,
    `Descuento: ${money(sale.discount || 0)}`,
    sale.promotion_name ? `Promo: ${sale.promotion_name}` : null,
    `TOTAL: ${money(sale.total)}`,
    `Recibido: ${money(sale.amount_received)}`,
    `Cambio: ${money(sale.change_due)}`,
    '------------------------------',
    '',
    config.footer
  ].filter((line) => line !== null).join('\n');
}

window.printSaleTicket = function printSaleTicket(saleResponse, options = {}) {
  const money = options.money || ((value) => `$${Number(value || 0).toFixed(2)}`);
  const config = { ...TICKET_DEFAULTS, ...options };
  const popup = window.open('', 'ticket', 'width=360,height=620');
  if (!popup) return;
  const pre = popup.document.createElement('pre');
  pre.style.cssText = 'font-family:monospace;font-size:13px;line-height:1.35;white-space:pre-wrap';
  pre.textContent = ticketText(saleResponse, config, money);
  popup.document.body.appendChild(pre);
  popup.focus();
  popup.print();
};
