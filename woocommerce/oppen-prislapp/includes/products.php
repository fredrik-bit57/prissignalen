<?php
/**
 * Turns WooCommerce products into products in the price file.
 */

defined( 'ABSPATH' ) || exit;

const OPPEN_PRISLAPP_TYPES = array( 'simple', 'variable' );

/** The price a private customer in Sweden sees, however the store has chosen to enter its prices. */
function oppen_prislapp_with_vat( WC_Product $product, $price ): string {
	$price = (float) $price;
	if ( wc_tax_enabled() && $product->is_taxable() && ! wc_prices_include_tax() ) {
		$price += array_sum( WC_Tax::calc_exclusive_tax( $price, WC_Tax::get_base_tax_rates( $product->get_tax_class() ) ) );
	}
	// A store that shows whole kronor also charges whole kronor.
	return number_format( round( $price, min( 2, wc_get_price_decimals() ) ), 2, '.', '' );
}

/** The fields of OppenPrislapp::product(), or null when the product has no price that everyone can pay. */
function oppen_prislapp_describe( WC_Product $product, ?WC_Product $parent = null ): ?array {
	if ( (float) $product->get_price() <= 0 ) {
		return null;
	}
	$name = $product->get_name();
	if ( $parent && $name === $parent->get_name() ) {
		$name .= ' - ' . wc_get_formatted_variation( $product, true, false, true );
	}
	$own_sku = $product->get_sku( 'edit' );
	$found   = array(
		'sku'      => '' !== $own_sku ? $own_sku : (string) $product->get_id(),
		'name'     => html_entity_decode( wp_strip_all_tags( $name ), ENT_QUOTES, 'UTF-8' ),
		'url'      => $product->get_permalink(),
		'in_stock' => $product->is_in_stock() && ! $product->is_on_backorder( 1 ),
		'price'    => oppen_prislapp_with_vat( $product, $product->get_price() ),
	);

	$gtin = preg_replace( '/[\s-]/', '', (string) $product->get_global_unique_id( 'edit' ) );
	if ( OppenPrislapp::is_barcode( $gtin ) ) {
		$found['gtin'] = $gtin;
	}
	// WooCommerce got a field for the maker's article number later than the one for barcodes.
	if ( is_callable( array( $product, 'get_mpn' ) ) && '' !== (string) $product->get_mpn() ) {
		$found['mpn'] = $product->get_mpn();
	}
	if ( taxonomy_exists( 'product_brand' ) ) {
		$brands = wp_get_post_terms( $parent ? $parent->get_id() : $product->get_id(), 'product_brand', array( 'fields' => 'names' ) );
		if ( is_array( $brands ) && 1 === count( $brands ) ) {
			$found['brand'] = html_entity_decode( $brands[0], ENT_QUOTES, 'UTF-8' );
		}
	}
	$categories = oppen_prislapp_categories_of( $parent ? $parent : $product );
	if ( $categories ) {
		$found['categories'] = $categories;
	}
	return oppen_prislapp_sale( $product, $found );
}

/** Only a sale that has started is shared. A coming one is the store's own business until then. */
function oppen_prislapp_sale( WC_Product $product, array $found ): array {
	$regular = $product->get_regular_price();
	if ( ! $product->is_on_sale() || (float) $regular <= (float) $product->get_price() ) {
		return $found;
	}
	$regular = oppen_prislapp_with_vat( $product, $regular );
	$dates   = array_filter( array( 'from' => $product->get_date_on_sale_from(), 'through' => $product->get_date_on_sale_to() ) );
	// Another plugin can lower the price in its own way, and then WooCommerce's dates say nothing about it.
	if ( $dates && (float) $product->get_price() === (float) $product->get_sale_price() ) {
		$found['campaign'] = array( 'price' => $found['price'] );
		foreach ( $dates as $key => $date ) {
			$found['campaign'][ $key ] = $date->format( 'Y-m-d\TH:i:sP' );
		}
		$found['price'] = $regular;
	} else {
		$found['regular_price'] = $regular;
	}
	return $found;
}

/**
 * Lines of JSON for one product, one for each variation it is sold in.
 *
 * @return array{0: string[], 1: int} The lines, and how many prices had to be left out.
 */
function oppen_prislapp_lines( WC_Product $product ): array {
	// Hidden and locked products are not shown to visitors, so they are not missing either.
	if ( 'hidden' === $product->get_catalog_visibility() || '' !== $product->get_post_password() ) {
		return array( array(), 0 );
	}
	if ( ! in_array( $product->get_type(), OPPEN_PRISLAPP_TYPES, true ) ) {
		return array( array(), 1 );
	}
	$parent = $product->is_type( 'variable' ) ? $product : null;
	$sold   = $parent ? array_filter( array_map( 'wc_get_product', $product->get_children() ) ) : array( $product );
	$lines  = array();
	$left   = 0;
	foreach ( $sold as $one ) {
		if ( $parent && 'publish' !== $one->get_status() ) {
			continue;
		}
		try {
			$found = oppen_prislapp_describe( $one, $parent );
			if ( $found ) {
				$lines[] = wp_json_encode( OppenPrislapp::product( $found ), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
				continue;
			}
			// Another plugin can fail on a single product, and that must not stop all the others.
		} catch ( Throwable $error ) {
			wc_get_logger()->warning( $one->get_id() . ': ' . $error->getMessage(), array( 'source' => 'oppen-prislapp' ) );
		}
		++$left;
	}
	return array( $lines, $left );
}
