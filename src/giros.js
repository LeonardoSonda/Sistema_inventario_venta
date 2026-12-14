
export const GIROS = {
  abarrotes: {
    id: 'abarrotes',
    label: 'Abarrotes',
    default_business_name: 'Abarrotes Demo',
    features: { services: false, expiry: true, materials: false, bulk: true, production: false },
    modules: { inventory: true, pos: true, orders: false, production: false, customers: true, returns: true, purchases: true, counts: true, import: true, dashboard: true },
    units: ['pieza', 'kilo', 'gramo', 'litro', 'paquete', 'caja', 'cartera'],
    fields: [
      { key: 'contenido', label: 'Contenido (45 g, 600 ml...)', type: 'text' },
      { key: 'conservacion', label: 'Conservacion', type: 'select', options: ['Ambiente', 'Refrigerado', 'Congelado'] }
    ],
    labels: {
      newProduct: 'Nuevo producto',
      editProduct: 'Editar producto',
      scanPlaceholder: 'Escanea o escribe codigo / nombre / marca',
      searchPlaceholder: 'Buscar producto, marca o codigo',
      stockHelp: 'Registra la fecha de caducidad en cada entrada de productos que caducan.'
    },
    categories: [
      ['Botanas y dulces', 'Papas, galletas, dulces y chocolates'],
      ['Bebidas', 'Refrescos, agua, jugos y energizantes'],
      ['Lacteos y huevo', 'Leche, crema, queso y huevo'],
      ['Abarrotes secos', 'Arroz, frijol, pasta, aceite y enlatados'],
      ['Limpieza y hogar', 'Detergente, cloro y papel'],
      ['Cuidado personal', 'Jabon, shampoo y pasta dental']
    ],
    products: [
      { code: 'BOT-PAPAS-45', name: 'Papas fritas 45 g', brand: 'Sabritas', category: 1, cost: 11, price: 17, stock: 48, min: 12, max: 120, reorder: 24, unit: 'pieza', perishable: true, shelfDays: 90, equivalences: [{ unit: 'caja', factor: 24 }], attributes: { contenido: '45 g', conservacion: 'Ambiente' } },
      { code: 'BOT-GALLETA-MAR', name: 'Galletas Marias 170 g', brand: 'Gamesa', category: 1, cost: 12, price: 18, stock: 30, min: 10, max: 90, reorder: 20, unit: 'pieza', perishable: true, shelfDays: 150, equivalences: [{ unit: 'caja', factor: 12 }], attributes: { contenido: '170 g', conservacion: 'Ambiente' } },
      { code: 'BOT-CHOC-MINI', name: 'Chocolate mini 20 g', brand: 'Carlos V', category: 1, cost: 4, price: 7, stock: 60, min: 20, max: 200, reorder: 40, unit: 'pieza', perishable: true, shelfDays: 180, equivalences: [{ unit: 'bolsa', factor: 30 }], attributes: { contenido: '20 g', conservacion: 'Ambiente' } },
      { code: 'BEB-REF-600', name: 'Refresco cola 600 ml', brand: 'Coca-Cola', category: 2, cost: 13.5, price: 20, stock: 60, min: 24, max: 144, reorder: 36, unit: 'pieza', perishable: true, shelfDays: 120, equivalences: [{ unit: 'paquete', factor: 6 }, { unit: 'caja', factor: 24 }], attributes: { contenido: '600 ml', conservacion: 'Ambiente' } },
      { code: 'BEB-AGUA-1L', name: 'Agua purificada 1 L', brand: 'Bonafont', category: 2, cost: 8, price: 13, stock: 40, min: 12, max: 120, reorder: 24, unit: 'pieza', perishable: false, equivalences: [{ unit: 'paquete', factor: 12 }], attributes: { contenido: '1 L', conservacion: 'Ambiente' } },
      { code: 'BEB-JUGO-1L', name: 'Jugo de naranja 1 L', brand: 'Jumex', category: 2, cost: 22, price: 32, stock: 18, min: 6, max: 60, reorder: 12, unit: 'pieza', perishable: true, shelfDays: 60, equivalences: [{ unit: 'caja', factor: 12 }], attributes: { contenido: '1 L', conservacion: 'Ambiente' } },
      { code: 'LAC-LECHE-1L', name: 'Leche entera 1 L', brand: 'Lala', category: 3, cost: 21, price: 28, stock: 36, min: 12, max: 96, reorder: 24, unit: 'pieza', perishable: true, shelfDays: 45, equivalences: [{ unit: 'caja', factor: 12 }], attributes: { contenido: '1 L', conservacion: 'Ambiente' } },
      { code: 'LAC-HUEVO', name: 'Huevo blanco', brand: 'San Juan', category: 3, cost: 2.2, price: 3.2, stock: 180, min: 60, max: 360, reorder: 90, unit: 'pieza', perishable: true, shelfDays: 21, equivalences: [{ unit: 'kilo', factor: 16 }, { unit: 'cartera', factor: 30 }], attributes: { contenido: 'Pieza', conservacion: 'Ambiente' } },
      { code: 'LAC-CREMA-200', name: 'Crema acida 200 ml', brand: 'Lala', category: 3, cost: 17, price: 25, stock: 14, min: 6, max: 40, reorder: 10, unit: 'pieza', perishable: true, shelfDays: 30, equivalences: [], attributes: { contenido: '200 ml', conservacion: 'Refrigerado' } },
      { code: 'SEC-ARROZ-1K', name: 'Arroz 1 kg', brand: 'Verde Valle', category: 4, cost: 22, price: 31, stock: 24, min: 8, max: 60, reorder: 16, unit: 'pieza', perishable: false, equivalences: [], attributes: { contenido: '1 kg', conservacion: 'Ambiente' } },
      { code: 'SEC-FRIJOL-GRANEL', name: 'Frijol negro a granel', brand: 'Sin marca', category: 4, cost: 28, price: 40, stock: 60, min: 15, max: 200, reorder: 30, unit: 'kilo', perishable: false, allowDecimal: true, equivalences: [{ unit: 'costal', factor: 25 }], attributes: { contenido: 'Granel', conservacion: 'Ambiente' } },
      { code: 'SEC-ACEITE-1L', name: 'Aceite vegetal 1 L', brand: '1-2-3', category: 4, cost: 36, price: 49, stock: 20, min: 6, max: 60, reorder: 12, unit: 'pieza', perishable: true, shelfDays: 270, equivalences: [{ unit: 'caja', factor: 12 }], attributes: { contenido: '1 L', conservacion: 'Ambiente' } },
      { code: 'SEC-ATUN-140', name: 'Atun en agua 140 g', brand: 'Dolores', category: 4, cost: 18, price: 26, stock: 36, min: 12, max: 120, reorder: 24, unit: 'pieza', perishable: true, shelfDays: 540, equivalences: [{ unit: 'caja', factor: 24 }], attributes: { contenido: '140 g', conservacion: 'Ambiente' } },
      { code: 'LIM-DET-1K', name: 'Detergente en polvo 1 kg', brand: 'Roma', category: 5, cost: 34, price: 48, stock: 14, min: 6, max: 40, reorder: 10, unit: 'pieza', perishable: false, equivalences: [], attributes: { contenido: '1 kg', conservacion: 'Ambiente' } },
      { code: 'LIM-CLORO-1L', name: 'Cloro 1 L', brand: 'Cloralex', category: 5, cost: 14, price: 22, stock: 22, min: 8, max: 60, reorder: 14, unit: 'pieza', perishable: false, equivalences: [{ unit: 'caja', factor: 12 }], attributes: { contenido: '1 L', conservacion: 'Ambiente' } },
      { code: 'CUI-JABON-150', name: 'Jabon de tocador 150 g', brand: 'Zest', category: 6, cost: 12, price: 19, stock: 28, min: 10, max: 80, reorder: 18, unit: 'pieza', perishable: false, equivalences: [{ unit: 'paquete', factor: 3 }], attributes: { contenido: '150 g', conservacion: 'Ambiente' } }
    ]
  },

  papeleria: {
    id: 'papeleria',
    label: 'Papeleria',
    default_business_name: 'Papeleria Demo',
    features: { services: true, expiry: false, materials: true, bulk: false, production: false },
    modules: { inventory: true, pos: true, orders: false, production: false, customers: true, returns: true, purchases: true, counts: true, import: true, dashboard: true },
    units: ['pieza', 'hoja', 'paquete', 'caja', 'millar', 'metro', 'servicio'],
    fields: [
      { key: 'formato', label: 'Formato / medida', type: 'select', options: ['Carta', 'Oficio', 'A4', 'Doble carta', 'Otro'] },
      { key: 'color', label: 'Color', type: 'text' }
    ],
    labels: {
      newProduct: 'Nuevo producto, material o servicio',
      editProduct: 'Editar producto, material o servicio',
      scanPlaceholder: 'Escanea o escribe codigo / nombre / servicio',
      searchPlaceholder: 'Buscar producto, material o servicio',
      stockHelp: 'Los servicios (copias, impresiones) descuentan solos el material que usan.'
    },
    categories: [
      ['Servicios', 'Copias, impresiones y trabajos de mostrador'],
      ['Papel', 'Hojas, paquetes, cartulinas y planillas'],
      ['Escritura', 'Plumas, lapices, marcadores y correctores'],
      ['Oficina', 'Carpetas, folders, clips y consumibles'],
      ['Consumibles de impresion', 'Tinta, toner y espirales']
    ],
    products: [
      { code: 'PAP-HOJA-CARTA', barcode: '7501000000011', name: 'Hoja blanca carta', brand: 'Report', category: 2, cost: 0.12, price: 0.5, stock: 2500, min: 500, max: 5000, reorder: 800, unit: 'hoja', allowDecimal: false, equivalences: [{ unit: 'paquete', factor: 500 }, { unit: 'caja', factor: 5000 }], attributes: { formato: 'Carta', color: 'Blanco' } },
      { code: 'PAP-HOJA-OFICIO', name: 'Hoja blanca oficio', brand: 'Report', category: 2, cost: 0.16, price: 0.7, stock: 1000, min: 300, max: 3000, reorder: 500, unit: 'hoja', equivalences: [{ unit: 'paquete', factor: 500 }], attributes: { formato: 'Oficio', color: 'Blanco' } },
      { code: 'PAP-CART-BLANCA', barcode: '7501000000042', name: 'Cartulina blanca', brand: 'Escolar', category: 2, cost: 3.5, price: 7, stock: 75, min: 15, max: 200, reorder: 25, unit: 'pieza', equivalences: [], attributes: { formato: 'Otro', color: 'Blanco' } },
      { code: 'CON-ESPIRAL-12', name: 'Espiral plastico 12 mm', brand: 'Generico', category: 5, cost: 4, price: 9, stock: 60, min: 15, max: 200, reorder: 30, unit: 'pieza', equivalences: [{ unit: 'caja', factor: 100 }], attributes: { formato: 'Otro', color: 'Negro' } },
      { code: 'ESC-LAP-HB', barcode: '7501000000028', name: 'Lapiz HB', brand: 'Mirado', category: 3, cost: 2.5, price: 5, stock: 80, min: 20, max: 200, reorder: 30, unit: 'pieza', equivalences: [{ unit: 'caja', factor: 12 }], attributes: { color: 'Amarillo' } },
      { code: 'ESC-PLU-AZUL', barcode: '7501000000059', name: 'Pluma azul', brand: 'Bic', category: 3, cost: 3, price: 7, stock: 60, min: 20, max: 180, reorder: 35, unit: 'pieza', equivalences: [{ unit: 'caja', factor: 12 }], attributes: { color: 'Azul' } },
      { code: 'ESC-MARC-NEGRO', name: 'Marcador permanente negro', brand: 'Sharpie', category: 3, cost: 14, price: 25, stock: 24, min: 6, max: 60, reorder: 12, unit: 'pieza', equivalences: [], attributes: { color: 'Negro' } },
      { code: 'OFI-FOLDER-CARTA', barcode: '7501000000035', name: 'Folder carta beige', brand: 'Esselte', category: 4, cost: 1.2, price: 3, stock: 120, min: 30, max: 300, reorder: 50, unit: 'pieza', equivalences: [{ unit: 'paquete', factor: 100 }], attributes: { formato: 'Carta', color: 'Beige' } },
      { code: 'OFI-CLIP-50', name: 'Clips estandar caja 50', brand: 'Baco', category: 4, cost: 6, price: 12, stock: 30, min: 8, max: 80, reorder: 15, unit: 'pieza', equivalences: [], attributes: {} },
      { code: 'SERV-COP-BN', name: 'Copia blanco y negro', category: 1, cost: 0, price: 1, type: 'servicio', unit: 'servicio', materials: [{ code: 'PAP-HOJA-CARTA', quantity: 1 }], attributes: { formato: 'Carta' } },
      { code: 'SERV-IMP-COLOR', name: 'Impresion color carta', category: 1, cost: 0, price: 8, type: 'servicio', unit: 'servicio', materials: [{ code: 'PAP-HOJA-CARTA', quantity: 1 }], attributes: { formato: 'Carta' } },
      { code: 'SERV-IMP-OFICIO', name: 'Impresion blanco y negro oficio', category: 1, cost: 0, price: 3, type: 'servicio', unit: 'servicio', materials: [{ code: 'PAP-HOJA-OFICIO', quantity: 1 }], attributes: { formato: 'Oficio' } },
      { code: 'SERV-ENG-CARTA', name: 'Engargolado carta', category: 1, cost: 0, price: 35, type: 'servicio', unit: 'servicio', materials: [{ code: 'CON-ESPIRAL-12', quantity: 1 }], attributes: { formato: 'Carta' } }
    ]
  },

  mascotas: {
    id: 'mascotas',
    label: 'Tienda de mascotas',
    default_business_name: 'Mascotas Demo',
    features: { services: true, expiry: true, materials: false, bulk: true, production: false },
    modules: { inventory: true, pos: true, orders: false, production: false, customers: true, returns: true, purchases: true, counts: true, import: true, dashboard: true },
    units: ['pieza', 'kilo', 'gramo', 'bulto', 'litro', 'servicio'],
    fields: [
      { key: 'especie', label: 'Especie', type: 'select', options: ['Perro', 'Gato', 'Ave', 'Pez', 'Roedor', 'Otro'] },
      { key: 'etapa', label: 'Etapa', type: 'select', options: ['Cachorro', 'Adulto', 'Senior', 'Todas'] },
      { key: 'tamano', label: 'Tamano', type: 'select', options: ['Chico', 'Mediano', 'Grande', 'Todos'] }
    ],
    labels: {
      newProduct: 'Nuevo producto o servicio',
      editProduct: 'Editar producto o servicio',
      scanPlaceholder: 'Escanea o escribe codigo / nombre / marca',
      searchPlaceholder: 'Buscar producto, marca o especie',
      stockHelp: 'El alimento se vende por kilo (granel) o por bulto: configura la equivalencia del bulto.'
    },
    categories: [
      ['Alimento', 'Croquetas, latas y premios'],
      ['Juguetes', 'Pelotas, cuerdas y rascadores'],
      ['Accesorios', 'Correas, camas, platos y transportadoras'],
      ['Higiene y salud', 'Shampoo, arena y antiparasitarios'],
      ['Servicios', 'Bano, corte y estetica']
    ],
    products: [
      { code: 'ALI-CROQ-PERRO-A', name: 'Croquetas perro adulto', brand: 'Pedigree', category: 1, cost: 28, price: 42, stock: 80, min: 20, max: 400, reorder: 60, unit: 'kilo', perishable: true, shelfDays: 270, allowDecimal: true, equivalences: [{ unit: 'bulto', factor: 20 }], attributes: { especie: 'Perro', etapa: 'Adulto', tamano: 'Todos' } },
      { code: 'ALI-CROQ-PERRO-C', name: 'Croquetas cachorro', brand: 'Pedigree', category: 1, cost: 34, price: 52, stock: 40, min: 10, max: 200, reorder: 30, unit: 'kilo', perishable: true, shelfDays: 270, allowDecimal: true, equivalences: [{ unit: 'bulto', factor: 10 }], attributes: { especie: 'Perro', etapa: 'Cachorro', tamano: 'Todos' } },
      { code: 'ALI-CROQ-GATO-A', name: 'Croquetas gato adulto', brand: 'Whiskas', category: 1, cost: 38, price: 58, stock: 40, min: 10, max: 200, reorder: 30, unit: 'kilo', perishable: true, shelfDays: 270, allowDecimal: true, equivalences: [{ unit: 'bulto', factor: 10 }], attributes: { especie: 'Gato', etapa: 'Adulto', tamano: 'Todos' } },
      { code: 'ALI-LATA-GATO', name: 'Alimento humedo gato 85 g', brand: 'Whiskas', category: 1, cost: 9, price: 15, stock: 48, min: 12, max: 144, reorder: 24, unit: 'pieza', perishable: true, shelfDays: 540, equivalences: [{ unit: 'caja', factor: 24 }], attributes: { especie: 'Gato', etapa: 'Adulto', tamano: 'Todos' } },
      { code: 'ALI-PECES-HOJUELA', name: 'Hojuelas para peces 28 g', brand: 'Tetra', category: 1, cost: 38, price: 62, stock: 10, min: 3, max: 30, reorder: 6, unit: 'pieza', perishable: true, shelfDays: 365, equivalences: [], attributes: { especie: 'Pez', etapa: 'Todas', tamano: 'Todos' } },
      { code: 'JUG-PELOTA', name: 'Pelota de hule', brand: 'Kong', category: 2, cost: 22, price: 45, stock: 20, min: 5, max: 60, reorder: 10, unit: 'pieza', perishable: false, equivalences: [], attributes: { especie: 'Perro', etapa: 'Todas', tamano: 'Mediano' } },
      { code: 'JUG-RASCADOR', name: 'Rascador de carton', brand: 'Generico', category: 2, cost: 40, price: 85, stock: 8, min: 2, max: 20, reorder: 4, unit: 'pieza', perishable: false, equivalences: [], attributes: { especie: 'Gato', etapa: 'Todas', tamano: 'Todos' } },
      { code: 'ACC-CORREA', name: 'Correa nylon mediana', brand: 'Generico', category: 3, cost: 45, price: 89, stock: 12, min: 4, max: 40, reorder: 8, unit: 'pieza', perishable: false, equivalences: [], attributes: { especie: 'Perro', etapa: 'Adulto', tamano: 'Mediano' } },
      { code: 'ACC-PLATO-ACERO', name: 'Plato de acero inoxidable', brand: 'Generico', category: 3, cost: 38, price: 75, stock: 14, min: 4, max: 40, reorder: 8, unit: 'pieza', perishable: false, equivalences: [], attributes: { especie: 'Otro', etapa: 'Todas', tamano: 'Todos' } },
      { code: 'HIG-ARENA-5K', name: 'Arena para gato 5 kg', brand: 'Fresh Step', category: 4, cost: 62, price: 95, stock: 15, min: 5, max: 40, reorder: 10, unit: 'pieza', perishable: false, equivalences: [], attributes: { especie: 'Gato', etapa: 'Todas', tamano: 'Todos' } },
      { code: 'HIG-SHAMPOO-250', name: 'Shampoo antipulgas 250 ml', brand: 'Generico', category: 4, cost: 48, price: 85, stock: 10, min: 3, max: 30, reorder: 6, unit: 'pieza', perishable: true, shelfDays: 540, equivalences: [], attributes: { especie: 'Perro', etapa: 'Todas', tamano: 'Todos' } },
      { code: 'SERV-BANO', name: 'Bano canino', category: 5, cost: 0, price: 180, type: 'servicio', unit: 'servicio', attributes: { especie: 'Perro', tamano: 'Todos' } },
      { code: 'SERV-CORTE', name: 'Corte de pelo', category: 5, cost: 0, price: 220, type: 'servicio', unit: 'servicio', attributes: { especie: 'Perro', tamano: 'Todos' } }
    ]
  },
  industrial: {
    id: 'industrial',
    label: 'Industrial (produccion)',
    default_business_name: 'Industria Demo',
    default_settings: { default_credit_limit: 100000, cash_withdraw_limit: 0 },
    features: { services: false, expiry: true, materials: false, bulk: true, production: true },
    modules: { inventory: true, pos: false, orders: true, production: true, customers: true, returns: true, purchases: true, counts: true, import: true, dashboard: true },
    units: ['kg', 'g', 'litro', 'ml', 'pieza', 'garrafa', 'tambo', 'cubeta', 'saco', 'caja'],
    fields: [
      { key: 'ubicacion', label: 'Ubicacion en almacen', type: 'text' },
      { key: 'presentacion', label: 'Presentacion (tambo 200 L, saco 25 kg...)', type: 'text' },
      { key: 'hoja_seguridad', label: 'Hoja de seguridad (nota o enlace)', type: 'text' }
    ],
    labels: {
      newProduct: 'Nueva materia prima o producto terminado',
      editProduct: 'Editar materia prima o producto terminado',
      scanPlaceholder: 'Codigo o nombre',
      searchPlaceholder: 'Buscar materia prima, producto o codigo',
      stockHelp: 'Registra el lote y la caducidad en cada entrada de materia prima.'
    },
    categories: [
      ['Materia prima', 'Quimicos e insumos para producir'],
      ['Producto terminado', 'Lo que se produce y se vende']
    ],
    products: [
      { code: 'MP-LAURIL', name: 'Lauril', brand: '', category: 1, cost: 38, price: 0, stock: 400, min: 60, max: 800, reorder: 120, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-AMIDA', name: 'Amida de coco', brand: '', category: 1, cost: 60, price: 0, stock: 60, min: 10, max: 150, reorder: 20, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-OXIDO', name: 'Oxido de amina', brand: '', category: 1, cost: 75, price: 0, stock: 60, min: 10, max: 150, reorder: 20, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-SAL', name: 'Sal', brand: '', category: 1, cost: 6, price: 0, stock: 300, min: 50, max: 600, reorder: 100, unit: 'kg', perishable: false, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-ACIDO', name: 'Acido dodecil benceno', brand: '', category: 1, cost: 55, price: 0, stock: 60, min: 10, max: 150, reorder: 20, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-SOSA', name: 'Sosa caustica', brand: '', category: 1, cost: 30, price: 0, stock: 25, min: 5, max: 60, reorder: 10, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-CONSERV', name: 'Conservador', brand: '', category: 1, cost: 120, price: 0, stock: 10, min: 2, max: 30, reorder: 4, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-NONIL', name: 'Nonil fenol 10 moles', brand: '', category: 1, cost: 70, price: 0, stock: 40, min: 8, max: 100, reorder: 15, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-COLOR', name: 'Colorante', brand: '', category: 1, cost: 200, price: 0, stock: 5, min: 1, max: 15, reorder: 2, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-FRAG-LIMON', name: 'Fragancia limon', brand: '', category: 1, cost: 180, price: 0, stock: 10, min: 2, max: 30, reorder: 4, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-FRAG-LAVANDA', name: 'Fragancia lavanda', brand: '', category: 1, cost: 180, price: 0, stock: 10, min: 2, max: 30, reorder: 4, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-FRAG-PINO', name: 'Fragancia pino', brand: '', category: 1, cost: 180, price: 0, stock: 10, min: 2, max: 30, reorder: 4, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-FRAG-FLORAL', name: 'Fragancia floral', brand: '', category: 1, cost: 180, price: 0, stock: 10, min: 2, max: 30, reorder: 4, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'MP-FRAG-FRUTAL', name: 'Fragancia frutal', brand: '', category: 1, cost: 180, price: 0, stock: 10, min: 2, max: 30, reorder: 4, unit: 'kg', perishable: true, shelfDays: 730, allowDecimal: true, equivalences: [], attributes: { ubicacion: 'Almacen de materia prima' } },
      { code: 'PT-DET-NEUTRO', name: 'Detergente neutro', brand: '', category: 2, cost: 0, price: 22, stock: 0, min: 100, max: 2000, reorder: 200, unit: 'litro', perishable: true, shelfLifeDays: 365, allowDecimal: true, equivalences: [{ unit: 'garrafa', factor: 20 }, { unit: 'tambo', factor: 200 }], attributes: { presentacion: 'A granel' } },
      { code: 'PT-DET-TRASTES', name: 'Detergente para trastes', brand: '', category: 2, cost: 0, price: 26, stock: 0, min: 100, max: 2000, reorder: 200, unit: 'litro', perishable: true, shelfLifeDays: 365, allowDecimal: true, equivalences: [{ unit: 'garrafa', factor: 20 }, { unit: 'tambo', factor: 200 }], attributes: { presentacion: 'A granel' } },
      { code: 'PT-DET-ROPA', name: 'Detergente para ropa', brand: '', category: 2, cost: 0, price: 28, stock: 0, min: 100, max: 2000, reorder: 200, unit: 'litro', perishable: true, shelfLifeDays: 365, allowDecimal: true, equivalences: [{ unit: 'garrafa', factor: 20 }, { unit: 'tambo', factor: 200 }], attributes: { presentacion: 'A granel' } },
      { code: 'PT-SHAMPOO-AUTO', name: 'Shampoo para autos', brand: '', category: 2, cost: 0, price: 24, stock: 0, min: 100, max: 2000, reorder: 200, unit: 'litro', perishable: true, shelfLifeDays: 365, allowDecimal: true, equivalences: [{ unit: 'garrafa', factor: 20 }, { unit: 'tambo', factor: 200 }], attributes: { presentacion: 'A granel' } },
      { code: 'PT-LIMP-PISOS', name: 'Limpiador de pisos', brand: '', category: 2, cost: 0, price: 18, stock: 0, min: 100, max: 2000, reorder: 200, unit: 'litro', perishable: true, shelfLifeDays: 365, allowDecimal: true, equivalences: [{ unit: 'garrafa', factor: 20 }, { unit: 'tambo', factor: 200 }], attributes: { presentacion: 'A granel' } }
    ],
    formulas: [
      { name: 'Detergente neutro', product: 'PT-DET-NEUTRO', base_quantity: 100, ingredients: [{ code: 'MP-LAURIL', quantity: 18 }, { code: 'MP-AMIDA', quantity: 1 }, { code: 'MP-OXIDO', quantity: 1 }, { code: 'MP-SAL', quantity: 4 }, { code: 'MP-ACIDO', quantity: 1 }, { code: 'MP-SOSA', quantity: 0.1 }, { code: 'MP-CONSERV', quantity: 0.1 } ], notes: 'Base para 100 litros; el resto es agua (no se controla).' },
      { name: 'Detergente para trastes (limon)', product: 'PT-DET-TRASTES', base_quantity: 100, ingredients: [{ code: 'MP-LAURIL', quantity: 18 }, { code: 'MP-AMIDA', quantity: 1 }, { code: 'MP-OXIDO', quantity: 1 }, { code: 'MP-SAL', quantity: 4 }, { code: 'MP-ACIDO', quantity: 1 }, { code: 'MP-SOSA', quantity: 0.1 }, { code: 'MP-CONSERV', quantity: 0.1 }, { code: 'MP-FRAG-LIMON', quantity: 0.5, alternatives: ['MP-FRAG-LAVANDA', 'MP-FRAG-PINO', 'MP-FRAG-FLORAL', 'MP-FRAG-FRUTAL'] }], notes: 'Base neutra + fragancia. CONFIRMAR con el cliente la cantidad de fragancia.' },
      { name: 'Detergente para ropa', product: 'PT-DET-ROPA', base_quantity: 100, ingredients: [{ code: 'MP-LAURIL', quantity: 18 }, { code: 'MP-AMIDA', quantity: 1 }, { code: 'MP-OXIDO', quantity: 1 }, { code: 'MP-SAL', quantity: 4 }, { code: 'MP-ACIDO', quantity: 1 }, { code: 'MP-SOSA', quantity: 0.1 }, { code: 'MP-CONSERV', quantity: 0.1 }, { code: 'MP-FRAG-LIMON', quantity: 0.5, alternatives: ['MP-FRAG-LAVANDA', 'MP-FRAG-PINO', 'MP-FRAG-FLORAL', 'MP-FRAG-FRUTAL'] }, { code: 'MP-COLOR', quantity: 0.05 }], notes: 'Base neutra + fragancia a elegir + colorante. CONFIRMAR cantidades y la variante Zote.' },
      { name: 'Shampoo para autos', product: 'PT-SHAMPOO-AUTO', base_quantity: 100, ingredients: [{ code: 'MP-LAURIL', quantity: 18 }, { code: 'MP-AMIDA', quantity: 1 }, { code: 'MP-OXIDO', quantity: 1 }, { code: 'MP-SAL', quantity: 4 }, { code: 'MP-ACIDO', quantity: 1 }, { code: 'MP-SOSA', quantity: 0.1 }, { code: 'MP-CONSERV', quantity: 0.1 }, { code: 'MP-COLOR', quantity: 0.05 }], notes: 'Base neutra sin fragancia, solo colorante. CONFIRMAR cantidad de colorante.' },
      { name: 'Limpiador de pisos', product: 'PT-LIMP-PISOS', base_quantity: 100, ingredients: [{ code: 'MP-LAURIL', quantity: 1 }, { code: 'MP-NONIL', quantity: 0.5 }, { code: 'MP-FRAG-LIMON', quantity: 0.5, alternatives: ['MP-FRAG-LAVANDA', 'MP-FRAG-PINO', 'MP-FRAG-FLORAL', 'MP-FRAG-FRUTAL'] }, { code: 'MP-CONSERV', quantity: 0.1 }], notes: 'La fragancia se elige entre 5 al producir.' }
    ]
  }
};

export const GIRO_IDS = Object.keys(GIROS);
export const giroProfile = (id) => GIROS[id] || GIROS.abarrotes;
export const GRANEL_UNITS = ['kilo', 'kg', 'g', 'gramo', 'litro', 'ml', 'metro'];
export const profileForClient = (id) => {
  const { label, features, modules, units, fields, labels } = giroProfile(id);
  return { giro_label: label, giro_features: features, giro_modules: modules, giro_units: units, giro_fields: fields, giro_labels: labels };
};
