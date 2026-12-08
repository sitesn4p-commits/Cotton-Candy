-- Import this file into the external MySQL database used by the Vercel API.
-- Create the database and user in the provider dashboard first.

CREATE TABLE IF NOT EXISTS categories (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(180) NOT NULL,
  type ENUM('service', 'hire') NOT NULL,
  description TEXT NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY categories_type_slug_unique (type, slug),
  KEY categories_active_name (active, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS promotions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  desktop_image_url VARCHAR(1000) NOT NULL,
  desktop_image_public_id VARCHAR(255) NOT NULL DEFAULT '',
  mobile_image_url VARCHAR(1000) NOT NULL,
  mobile_image_public_id VARCHAR(255) NOT NULL DEFAULT '',
  discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  applies_to ENUM('all', 'service', 'hire') NOT NULL DEFAULT 'all',
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  show_on_load TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY promotions_enabled_created (enabled, created_at),
  KEY promotions_featured (enabled, show_on_load, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS offerings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(180) NOT NULL,
  type ENUM('service', 'hire') NOT NULL,
  category_id BIGINT UNSIGNED NOT NULL,
  description TEXT NOT NULL,
  price DECIMAL(10,2) NOT NULL DEFAULT 0,
  availability ENUM('available', 'limited', 'unavailable') NOT NULL DEFAULT 'available',
  featured TINYINT(1) NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  image_url VARCHAR(1000) NOT NULL,
  image_public_id VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY offerings_public (active, availability, type, featured),
  CONSTRAINT offerings_category_fk FOREIGN KEY (category_id) REFERENCES categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tracking_id VARCHAR(40) NOT NULL,
  type ENUM('service', 'hire') NOT NULL,
  offering_id BIGINT UNSIGNED NULL,
  offering_name VARCHAR(180) NOT NULL,
  customer_name VARCHAR(180) NOT NULL,
  email VARCHAR(320) NOT NULL,
  phone VARCHAR(80) NOT NULL DEFAULT '',
  event_type VARCHAR(160) NOT NULL DEFAULT '',
  event_date DATE NULL,
  notes TEXT NOT NULL,
  status ENUM('pending', 'active', 'complete', 'cancel') NOT NULL DEFAULT 'pending',
  hire_days SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  unit_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  subtotal DECIMAL(10,2) NOT NULL DEFAULT 0,
  discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  total_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  promotion_id BIGINT UNSIGNED NULL,
  promotion_title VARCHAR(180) NOT NULL DEFAULT '',
  advance_payment_complete TINYINT(1) NOT NULL DEFAULT 0,
  advance_payment_completed_at DATETIME NULL,
  active_email_sent_at DATETIME NULL,
  completed_email_sent_at DATETIME NULL,
  marketing_consent TINYINT(1) NOT NULL DEFAULT 0,
  marketing_consent_at DATETIME NULL,
  marketing_unsubscribed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY service_requests_tracking_unique (tracking_id),
  KEY service_requests_email_created (email, created_at),
  KEY service_requests_status_created (status, created_at),
  CONSTRAINT service_requests_offering_fk FOREIGN KEY (offering_id) REFERENCES offerings(id) ON DELETE SET NULL,
  CONSTRAINT service_requests_promotion_fk FOREIGN KEY (promotion_id) REFERENCES promotions(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contact_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(180) NOT NULL,
  email VARCHAR(320) NOT NULL,
  phone VARCHAR(80) NOT NULL DEFAULT '',
  event_type VARCHAR(160) NOT NULL DEFAULT '',
  event_date DATE NULL,
  message TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY contact_messages_read_created (is_read, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS media_assets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(180) NOT NULL,
  kind ENUM('image', 'video') NOT NULL,
  category VARCHAR(120) NOT NULL DEFAULT 'celebrations',
  url VARCHAR(1000) NOT NULL,
  source ENUM('upload', 'youtube') NOT NULL DEFAULT 'upload',
  public_id VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY media_assets_kind_created (kind, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(320) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY newsletter_email_unique (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id BIGINT UNSIGNED NOT NULL,
  type ENUM('updated', 'cancelled') NOT NULL,
  message VARCHAR(500) NOT NULL,
  details TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY order_notifications_read_created (is_read, created_at),
  CONSTRAINT order_notifications_request_fk FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_web_push_subscriptions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  endpoint VARCHAR(2000) NOT NULL,
  p256dh VARCHAR(500) NOT NULL,
  auth_key VARCHAR(500) NOT NULL,
  admin_id VARCHAR(180) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY web_push_endpoint_unique (endpoint(191)),
  KEY web_push_active (active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS promotion_emails (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id BIGINT UNSIGNED NOT NULL,
  promotion_id BIGINT UNSIGNED NOT NULL,
  recipient_email VARCHAR(320) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  resend_email_id VARCHAR(255) NOT NULL DEFAULT '',
  sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY promotion_emails_request_promotion (request_id, promotion_id, sent_at),
  CONSTRAINT promotion_emails_request_fk FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
  CONSTRAINT promotion_emails_promotion_fk FOREIGN KEY (promotion_id) REFERENCES promotions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS site_settings (
  id TINYINT UNSIGNED NOT NULL,
  setting_key VARCHAR(40) NOT NULL DEFAULT 'main',
  hero_main_url VARCHAR(1000) NOT NULL DEFAULT '',
  hero_small_url VARCHAR(1000) NOT NULL DEFAULT '',
  hero_slides_json TEXT NOT NULL,
  intro_main_url VARCHAR(1000) NOT NULL DEFAULT '',
  intro_small_url VARCHAR(1000) NOT NULL DEFAULT '',
  about_hero_url VARCHAR(1000) NOT NULL DEFAULT '',
  about_story_url VARCHAR(1000) NOT NULL DEFAULT '',
  about_finishing_url VARCHAR(1000) NOT NULL DEFAULT '',
  gallery_hero_url VARCHAR(1000) NOT NULL DEFAULT '',
  bookings_hero_url VARCHAR(1000) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY site_settings_key_unique (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO site_settings (id, setting_key, hero_slides_json)
VALUES (1, 'main', '[]')
ON DUPLICATE KEY UPDATE id = id;
