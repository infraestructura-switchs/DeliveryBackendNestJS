# CHASQUI Backend NestJS

API administrativa y móvil local. NestJS y TypeScript acceden a MariaDB mediante servicios y repositorios. React consume la API administrativa y las aplicaciones móviles usan el contrato /api/mobile/v1.

## Preparación

Requisitos: Node.js 24, npm y una MariaDB sintética compatible con el esquema existente. No usar datos ni credenciales de producción.

    npm ci
    npm run lint
    npm test
    npm run build

Copiar .env.example como referencia para configurar el entorno del proceso. Exportar las variables antes de iniciar. Los secretos se leen desde archivos locales ignorados por Git. No incluirlos en el repositorio ni en imágenes.

    npm start

La API escucha en el puerto configurado. Para habilitar escrituras se requiere una cuenta dedicada de laboratorio, permisos mínimos y las opciones explícitas correspondientes. Las migraciones incrementales deben revisarse y probarse exclusivamente en una base sintética aislada. No se incluyen respaldos ni datos reales.

## Arquitectura y contratos

Los módulos de src agrupan autenticación, administración, pedidos, finanzas, catálogo y movilidad. Los controladores definen rutas y controles de acceso. Los servicios concentran operaciones y transacciones. Los contratos móviles versionados están en docs/openapi-mobile-lab.json. docs/API_ROUTES.md contiene un inventario estático de rutas. Consultar los DTO y guards para entradas y permisos vigentes.

## Validación

npm test ejecuta pruebas unitarias. npm run test:integration ejecuta las pruebas de integración disponibles. Revisar sus requisitos y configurar únicamente recursos sintéticos aislados. Algunas pruebas diferenciales dependen de PHP o de una referencia local que no se distribuye.

## Límites

Las comunicaciones externas, pagos y PQR móviles permanecen bloqueados hasta validar sus contratos. La equivalencia completa con PHP requiere pruebas diferenciales sobre la versión de referencia. Los scripts internos de aprovisionamiento y las evidencias de laboratorio quedan fuera de esta distribución.

## Documentación

- docs/ARCHITECTURE.md
- docs/TESTING.md
- docs/API_ROUTES.md
- docs/openapi-mobile-lab.json
