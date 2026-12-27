<?php
/**
 * Plugin Name: Öppen prislapp för WooCommerce
 * Plugin URI: https://prissignalen.se/oppen-prislapp/verktyg/
 * Description: Delar butikens priser öppet enligt standarden Öppen prislapp. Inga priser delas förrän du själv väljer det.
 * Version: 0.5.1
 * Requires at least: 6.5
 * Requires PHP: 7.4
 * Requires Plugins: woocommerce
 * WC requires at least: 9.2
 * WC tested up to: 11.4
 * Author: Prissignalen
 * Author URI: https://prissignalen.se/
 * License: GPL-2.0-or-later
 */

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/includes/OppenPrislapp.php';
require_once __DIR__ . '/includes/categories.php';
require_once __DIR__ . '/includes/products.php';
require_once __DIR__ . '/includes/files.php';
require_once __DIR__ . '/includes/settings.php';

add_action(
	'before_woocommerce_init',
	function () {
		if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
		}
	}
);

register_deactivation_hook( __FILE__, 'oppen_prislapp_stop' );
