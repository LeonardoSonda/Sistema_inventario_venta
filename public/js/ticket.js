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
    sale.credit_amount > 0 ? `A FIADO: ${money(sale.credit_amount)}` : null,
    sale.customer_name ? `Cliente: ${sale.customer_name}` : null,
    sale.credit_amount > 0 && sale.customer_balance != null ? `Saldo total del cliente: ${money(sale.customer_balance)}` : null,
    sale.promised_date ? `Pago prometido: ${sale.promised_date}` : null,
    sale.credit_amount > 0 ? '\nFirma de conformidad:\n\n______________________' : null,
    '------------------------------',
    '',
    config.footer
  ].filter((line) => line !== null).join('\n');
}

function openPrint(content) {
  const popup = window.open('', 'ticket', 'width=360,height=620');
  if (!popup) return;
  const pre = popup.document.createElement('pre');
  pre.style.cssText = 'font-family:monospace;font-size:13px;line-height:1.35;white-space:pre-wrap';
  pre.textContent = content;
  popup.document.body.appendChild(pre);
  popup.focus();
  popup.print();
}

window.printSaleTicket = function printSaleTicket(saleResponse, options = {}) {
  const money = options.money || ((value) => `$${Number(value || 0).toFixed(2)}`);
  openPrint(ticketText(saleResponse, { ...TICKET_DEFAULTS, ...options }, money));
};

const KIND_LABELS = { proveedor: 'Pago a proveedor', gasto: 'Gasto del negocio', otro: 'Otra salida' };

window.printCashVoucher = function printCashVoucher(movement, options = {}) {
  const money = options.money || ((value) => `$${Number(value || 0).toFixed(2)}`);
  openPrint([
    String(options.businessName || TICKET_DEFAULTS.businessName).toUpperCase(),
    'VALE DE SALIDA DE CAJA',
    '------------------------------',
    `Folio: ${movement.folio}`,
    `Fecha: ${new Date(movement.created_at).toLocaleString('es-MX')}`,
    `Tipo: ${KIND_LABELS[movement.kind] || movement.kind}`,
    movement.supplier_name ? `Proveedor: ${movement.supplier_name}` : null,
    `Concepto: ${movement.concept}`,
    movement.reference ? `Factura/nota: ${movement.reference}` : null,
    `MONTO: ${money(movement.amount)}`,
    `Entrego: ${movement.user}`,
    movement.authorized_by ? `Autorizo: ${movement.authorized_by}` : null,
    '------------------------------',
    '',
    'Recibio: ______________________',
    '',
    'Firma: ________________________'
  ].filter((line) => line !== null).join('\n'));
};

window.printPaymentReceipt = function printPaymentReceipt(payment, options = {}) {
  const money = options.money || ((value) => `$${Number(value || 0).toFixed(2)}`);
  openPrint([
    String(options.businessName || TICKET_DEFAULTS.businessName).toUpperCase(),
    'RECIBO DE ABONO',
    '------------------------------',
    `Fecha: ${new Date(payment.created_at).toLocaleString('es-MX')}`,
    `Cliente: ${options.customerName}`,
    `ABONO: ${money(payment.amount)}`,
    `Saldo pendiente: ${money(options.balance)}`,
    `Recibio: ${payment.user}`,
    '------------------------------',
    '',
    'Gracias por su pago.'
  ].join('\n'));
};
