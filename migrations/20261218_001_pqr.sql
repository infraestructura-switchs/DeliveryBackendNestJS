-- Additive PQR schema. Local synthetic laboratory only.
-- PQR cases linked to an order. Customer opens them, admin attends, rider comments when asked.
CREATE TABLE IF NOT EXISTS `pqr_types` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(64) NOT NULL,
  `title_en` varchar(191) NOT NULL,
  `title_es` varchar(191) NOT NULL,
  `is_enabled` tinyint(1) NOT NULL DEFAULT 1,
  `sort_order` int NOT NULL DEFAULT 0,
  `created_at` datetime NULL DEFAULT NULL,
  `updated_at` datetime NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_pqr_type_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pqr_cases` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(32) NOT NULL DEFAULT '',
  `order_id` int NOT NULL,
  `uid` int NOT NULL,
  `type_id` int unsigned NOT NULL,
  `description` text NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'abierta',
  `assigned_admin_id` int NOT NULL DEFAULT 0,
  `sla_due_at` datetime NOT NULL,
  `resolution_summary` text NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  `closed_at` datetime NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_pqr_case_order` (`order_id`, `status`),
  KEY `idx_pqr_case_uid` (`uid`, `id`),
  KEY `idx_pqr_case_status` (`status`, `sla_due_at`),
  KEY `idx_pqr_case_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pqr_messages` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `case_id` int unsigned NOT NULL,
  `author_type` varchar(16) NOT NULL,
  `author_id` int NOT NULL DEFAULT 0,
  `visibility` varchar(16) NOT NULL,
  `body` text NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_pqr_msg_case` (`case_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO pqr_types (code,title_en,title_es,is_enabled,sort_order,created_at,updated_at) SELECT 'peticion','Petition','Petición',1,1,NOW(),NOW() WHERE NOT EXISTS (SELECT 1 FROM pqr_types WHERE code='peticion');
INSERT INTO pqr_types (code,title_en,title_es,is_enabled,sort_order,created_at,updated_at) SELECT 'queja','Complaint','Queja',1,2,NOW(),NOW() WHERE NOT EXISTS (SELECT 1 FROM pqr_types WHERE code='queja');
INSERT INTO pqr_types (code,title_en,title_es,is_enabled,sort_order,created_at,updated_at) SELECT 'reclamo','Claim','Reclamo',1,3,NOW(),NOW() WHERE NOT EXISTS (SELECT 1 FROM pqr_types WHERE code='reclamo');
INSERT INTO pqr_types (code,title_en,title_es,is_enabled,sort_order,created_at,updated_at) SELECT 'sugerencia','Suggestion','Sugerencia',1,4,NOW(),NOW() WHERE NOT EXISTS (SELECT 1 FROM pqr_types WHERE code='sugerencia');
