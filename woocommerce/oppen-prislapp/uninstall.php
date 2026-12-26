<?php
/**
 * Removes everything the plugin has saved.
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'oppen_prislapp_store' );
delete_option( 'oppen_prislapp_result' );
delete_option( 'oppen_prislapp_run' );
delete_option( 'oppen_prislapp_categories' );
delete_option( 'oppen_prislapp_own_names' );

$folder = trailingslashit( wp_upload_dir( null, false )['basedir'] ) . 'oppen-prislapp/';
foreach ( (array) glob( $folder . '*' ) as $file ) {
	wp_delete_file( $file );
}
if ( is_dir( $folder ) ) {
	rmdir( $folder );
}
