# Arquitectura

NestJS agrupa controladores, servicios, validaciones y acceso a MariaDB por módulo. La autenticación y los permisos se verifican en servidor. Las operaciones transaccionales de pedidos y finanzas coordinan los cambios relacionados.

La API administrativa sirve al frontend React. La API móvil bajo /api/mobile/v1 es optativa y debe ejecutarse contra un laboratorio sintético aislado. Su contrato está en openapi-mobile-lab.json. API_ROUTES.md es un índice estático de decoradores, no sustituye los guards ni los DTO.

## Migraciones y configuración

Las migraciones incluidas son incrementales. Revisarlas y probarlas sobre una base sintética antes de aplicarlas. El repositorio no contiene un respaldo de la base ni credenciales. Las escrituras requieren configuración explícita y permisos mínimos.

## Límites conocidos

La equivalencia completa con PHP requiere pruebas diferenciales adicionales. Las integraciones externas de pagos y notificaciones y los contratos PQR móviles siguen bloqueados. La entrega de comprobantes adicionales y la liquidación administrativa móvil autónoma permanecen pendientes.
