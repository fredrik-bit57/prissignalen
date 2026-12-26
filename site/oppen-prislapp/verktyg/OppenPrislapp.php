<?php
/**
 * Öppen prislapp 0.5: builds the two files of the standard. PHP 7.4 or newer, no dependencies.
 * https://prissignalen.se/oppen-prislapp/
 *
 * SPDX-License-Identifier: MIT
 */

if ( ! class_exists( 'OppenPrislapp' ) ) {

final class OppenPrislapp {
	const VERSION = '0.5';
	const STANDARD = 'https://prissignalen.se/oppen-prislapp/sa-fungerar-det-0.5.html';
	const GOOGLE_CATEGORIES = 'https://www.google.com/basepages/producttype/taxonomy-with-ids.sv-SE.txt';
	const UNITS = array( 'GRM' => 'mass', 'KGM' => 'mass', 'MLT' => 'volume', 'CLT' => 'volume', 'DLT' => 'volume', 'LTR' => 'volume', 'MMT' => 'length', 'CMT' => 'length', 'MTR' => 'length', 'MTK' => 'area', 'C62' => 'pieces' );
	const CONDITIONS = array( 'used' => 'UsedCondition', 'refurbished' => 'RefurbishedCondition', 'damaged' => 'DamagedCondition' );

	/**
	 * oppen-prislapp.json. Publishing it lets anyone use the prices, as STANDARD describes.
	 *
	 * @param array $store  name, url, company, and if wanted org_number, contact and note (what is missing from the prices).
	 * @param array $prices Rows with format and url. A price file for one shop also has shop, with code and name, and if wanted
	 *                      address, company and org_number. One for home delivery to an area has area, a name.
	 *                      A file with only some of the products can have categories, a list of official codes.
	 */
	public static function store_file( array $store, array $prices ): array {
		foreach ( array( 'name', 'url', 'company' ) as $key ) {
			self::demand( self::filled( $store, $key ), "store: $key is missing" );
		}
		self::demand( self::is_https( $store['url'] ), 'store: url must start with https://' );
		$number = $store['org_number'] ?? '';
		self::check_org_number( $number, 'store' );
		self::demand( (bool) $prices, 'prices: at least one row is needed' );
		$shops = array();
		foreach ( $prices as $row ) {
			self::demand( self::filled( $row, 'format' ) && self::is_https( $row['url'] ?? '' ), 'prices: each row needs format and an https url' );
			self::demand( ! isset( $row['categories'] ) || self::is_texts( $row['categories'] ), 'prices: categories is a list of codes' );
			if ( ! isset( $row['shop'] ) && ! isset( $row['area'] ) ) {
				continue;
			}
			self::demand( 'price-file' === $row['format'], 'prices: only a price-file can have shop or area' );
			self::demand( ! isset( $row['shop'], $row['area'] ), 'prices: a row has shop or area, not both' );
			self::demand( ! isset( $row['area'] ) || self::filled( $row, 'area' ), 'prices: area is the name of the area' );
			if ( ! isset( $row['shop'] ) ) {
				continue;
			}
			$shop = $row['shop'];
			self::demand( self::filled( $shop, 'code' ) && self::filled( $shop, 'name' ), 'prices: shop needs code and name, as text' );
			self::demand( ( $shops[ $shop['code'] ] ?? $shop['name'] ) === $shop['name'], "prices: the shop {$shop['code']} has two names" );
			$shops[ $shop['code'] ] = $shop['name'];
			self::check_org_number( $shop['org_number'] ?? '', 'prices' );
		}
		$file = array(
			'version'  => self::VERSION,
			'standard' => self::STANDARD,
			'store'    => array( 'name' => $store['name'], 'url' => $store['url'], 'company' => $store['company'] ),
		);
		if ( '' !== $number ) {
			$file['store']['org_number'] = $number;
		}
		if ( self::filled( $store, 'contact' ) ) {
			$file['contact'] = $store['contact'];
		}
		$file['covers'] = self::filled( $store, 'note' ) ? 'part' : 'all';
		if ( 'part' === $file['covers'] ) {
			$file['note'] = $store['note'];
		}
		$file['prices'] = array_values( $prices );
		return $file;
	}

	/** One product in the price file. The fields are described at https://prissignalen.se/oppen-prislapp/verktyg/ai.md */
	public static function product( array $p ): array {
		// Databases often give an empty text for what is not known, and that is the same as leaving it out.
		$p   = array_filter( $p, fn( $value ) => null !== $value && '' !== $value );
		$sku = isset( $p['sku'] ) ? trim( (string) $p['sku'] ) : '';
		self::demand( '' !== $sku, 'sku is missing' );
		self::demand( self::filled( $p, 'name' ), "$sku: name is missing" );
		self::demand( self::is_https( $p['url'] ?? '' ), "$sku: url must start with https://" );
		$product = array( '@type' => 'Product', 'sku' => $sku, 'name' => $p['name'] );
		if ( isset( $p['gtin'] ) ) {
			self::demand( self::is_barcode( $p['gtin'] ), "$sku: gtin is not a valid barcode" );
			$product['gtin'] = (string) $p['gtin'];
		}
		if ( isset( $p['mpn'] ) ) {
			$product['mpn'] = (string) $p['mpn'];
		}
		if ( isset( $p['brand'] ) ) {
			$product['brand'] = array( '@type' => 'Brand', 'name' => $p['brand'] );
		}
		self::demand( ! isset( $p['categories'] ) || self::is_texts( $p['categories'] ), "$sku: categories is a list of texts" );
		self::demand( ! isset( $p['google_category'] ) || is_int( $p['google_category'] ), "$sku: google_category is the number in Google's list" );
		if ( isset( $p['categories'] ) ) {
			$product['category'] = array_values( $p['categories'] );
		}
		if ( isset( $p['google_category'] ) ) {
			$product['category'][] = array( '@type' => 'CategoryCode', 'codeValue' => (string) $p['google_category'], 'inCodeSet' => self::GOOGLE_CATEGORIES );
		}
		if ( isset( $p['deposit'] ) ) {
			$product['additionalProperty'][] = array( '@type' => 'PropertyValue', 'propertyID' => 'pant', 'value' => self::amount( $p['deposit'], "$sku: deposit" ), 'unitText' => 'SEK' );
		}
		if ( isset( $p['price_for'] ) ) {
			$product['additionalProperty'][] = array( '@type' => 'PropertyValue', 'propertyID' => 'losvikt', 'value' => true );
		}

		$offer = array( '@type' => 'Offer', 'url' => $p['url'] );
		if ( isset( $p['in_stock'] ) ) {
			self::demand( is_bool( $p['in_stock'] ), "$sku: in_stock is true or false" );
			$offer['availability'] = 'https://schema.org/' . ( $p['in_stock'] ? 'InStock' : 'OutOfStock' );
		}
		if ( isset( $p['condition'] ) ) {
			self::demand( isset( self::CONDITIONS[ $p['condition'] ] ), "$sku: condition is used, refurbished or damaged" );
			$offer['itemCondition'] = 'https://schema.org/' . self::CONDITIONS[ $p['condition'] ];
		}
		$offer['priceSpecification'] = self::prices( $p, $sku );
		$product['offers'] = array( $offer );
		return $product;
	}

	/**
	 * The price file.
	 *
	 * @param array[]           $products From product().
	 * @param DateTimeInterface $modified When the prices were right.
	 */
	public static function price_file( array $products, DateTimeInterface $modified ): array {
		self::demand( (bool) $products, 'there are no products' );
		$skus = array();
		foreach ( $products as $product ) {
			self::demand( ! isset( $skus[ $product['sku'] ] ), "{$product['sku']}: two products have this sku" );
			$skus[ $product['sku'] ] = true;
		}
		return array(
			'@context'        => 'https://schema.org',
			'@type'           => 'DataFeed',
			'license'         => self::STANDARD,
			'dateModified'    => $modified->format( 'Y-m-d\TH:i:sP' ),
			'dataFeedElement' => array_values( $products ),
		);
	}

	/** The company number of a sole trader is a personal number. Its month is 01 to 12, and a company has at least 20 there. */
	public static function is_personal_number( string $org_number ): bool {
		return '' !== $org_number && (int) substr( $org_number, 2, 2 ) < 20;
	}

	public static function is_barcode( $value ): bool {
		$digits = (string) $value;
		if ( ! preg_match( '/^(\d{8}|\d{12}|\d{13}|\d{14})$/D', $digits ) ) {
			return false;
		}
		$sum = 0;
		foreach ( str_split( strrev( substr( $digits, 0, -1 ) ) ) as $i => $digit ) {
			$sum += (int) $digit * ( $i % 2 ? 1 : 3 );
		}
		return ( 10 - $sum % 10 ) % 10 === (int) substr( $digits, -1 );
	}

	private static function prices( array $p, string $sku ): array {
		$prices = array( self::price( $p['price'] ?? null, "$sku: price" ) );
		if ( isset( $p['pack'] ) ) {
			$pack = $p['pack'];
			$unit = $pack['unit'] ?? '';
			$per  = $pack['per_unit'] ?? $unit;
			foreach ( array( $pack['amount'] ?? null, $pack['per_amount'] ?? 1 ) as $number ) {
				self::demand( ( is_int( $number ) || is_float( $number ) ) && $number > 0, "$sku: the amounts in pack are numbers above zero" );
			}
			self::demand( isset( self::UNITS[ $unit ], self::UNITS[ $per ] ) && self::UNITS[ $unit ] === self::UNITS[ $per ], "$sku: the units in pack are " . implode( ', ', array_keys( self::UNITS ) ) . ', and both measure the same thing' );
			$prices[0]['referenceQuantity'] = self::quantity( $pack['amount'], $unit ) + array( 'valueReference' => self::quantity( $pack['per_amount'] ?? 1, $per ) );
		}
		if ( isset( $p['campaign'] ) ) {
			$campaign = $p['campaign'];
			$dates = self::dates( $campaign, "$sku: campaign" );
			self::demand( (bool) $dates, "$sku: a campaign needs from or through. Without dates, give the lower price as price" );
			$lower = self::price( $campaign['price'] ?? null, "$sku: campaign" );
			self::demand( (float) $lower['price'] < (float) $prices[0]['price'], "$sku: the price in campaign must be lower than price" );
			$prices[] = $lower + $dates;
			if ( '' !== ( $campaign['lowest_30_days'] ?? '' ) ) {
				$prices[] = self::price( $campaign['lowest_30_days'], "$sku: lowest_30_days" ) + array( 'priceType' => 'https://schema.org/StrikethroughPrice' ) + $dates;
			}
		}
		if ( isset( $p['regular_price'] ) ) {
			$regular = self::price( $p['regular_price'], "$sku: regular_price" );
			self::demand( (float) $regular['price'] >= (float) $prices[0]['price'], "$sku: regular_price must not be lower than price" );
			$prices[] = $regular + array( 'priceType' => 'https://schema.org/RegularPrice' );
		}
		if ( isset( $p['member'] ) ) {
			$member = $p['member'];
			self::demand( self::filled( $member, 'name' ) && self::filled( $member, 'requirement' ), "$sku: member needs name and requirement" );
			$prices[] = self::price( $member['price'] ?? null, "$sku: member" ) + array(
				'validForMemberTier' => array( '@type' => 'MemberProgramTier', 'name' => $member['name'], 'hasTierRequirement' => $member['requirement'] ),
			) + self::dates( $member, "$sku: member" );
		}
		if ( isset( $p['multibuy'] ) ) {
			$multibuy = $p['multibuy'];
			$count = $multibuy['count'] ?? 0;
			self::demand( is_int( $count ) && $count > 1, "$sku: multibuy needs a count of at least 2" );
			$prices[] = self::price( $multibuy['price'] ?? null, "$sku: multibuy" ) + array(
				'eligibleQuantity'  => array( '@type' => 'QuantitativeValue', 'minValue' => $count, 'unitCode' => 'C62' ),
				'referenceQuantity' => self::quantity( $count, 'C62' ),
			) + self::dates( $multibuy, "$sku: multibuy" );
		}
		if ( isset( $p['price_for'] ) ) {
			// Sold by weight: every price is for the same quantity, and not for one item.
			$size = $p['price_for']['amount'] ?? 1;
			$unit = $p['price_for']['unit'] ?? '';
			self::demand( ! isset( $p['pack'] ) && ! isset( $p['multibuy'] ), "$sku: price_for cannot be used together with pack or multibuy" );
			self::demand( ( is_int( $size ) || is_float( $size ) ) && $size > 0, "$sku: the amount in price_for is a number above zero" );
			self::demand( in_array( self::UNITS[ $unit ] ?? '', array( 'mass', 'volume' ), true ), "$sku: the unit in price_for is a weight or a volume, such as KGM" );
			foreach ( $prices as $i => $price ) {
				$prices[ $i ]['referenceQuantity'] = self::quantity( $size, $unit );
			}
		}
		return $prices;
	}

	private static function check_org_number( string $number, string $where ): void {
		self::demand( '' === $number || preg_match( '/^\d{6}-\d{4}$/D', $number ), "$where: org_number is written 556000-0000" );
		self::demand( ! self::is_personal_number( $number ), "$where: org_number is a personal number, leave it out" );
	}

	private static function price( $value, string $where ): array {
		return array( '@type' => 'UnitPriceSpecification', 'price' => self::amount( $value, $where ), 'priceCurrency' => 'SEK' );
	}

	/** Kronor as text with two decimals, because text cannot turn 24.90 into 24.899999. */
	private static function amount( $value, string $where ): string {
		// PHP 7 writes a decimal comma in some languages, but never in JSON.
		$value = is_float( $value ) ? json_encode( $value ) : $value;
		self::demand( ( is_int( $value ) || is_string( $value ) ) && preg_match( '/^\d+(\.\d+)?$/D', (string) $value ), "$where is not a number such as 24.90" );
		$text = number_format( (float) $value, 2, '.', '' );
		self::demand( (float) $text > 0, "$where must be more than zero" );
		return $text;
	}

	private static function quantity( $amount, string $unit ): array {
		return array( '@type' => 'QuantitativeValue', 'value' => $amount, 'unitCode' => $unit );
	}

	private static function dates( array $given, string $where ): array {
		$dates = array();
		foreach ( array( 'from' => 'validFrom', 'through' => 'validThrough' ) as $key => $name ) {
			if ( '' !== ( $given[ $key ] ?? '' ) ) {
				$pattern = '/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2}))?$/D';
				self::demand( is_string( $given[ $key ] ) && preg_match( $pattern, $given[ $key ] ) && checkdate( (int) substr( $given[ $key ], 5, 2 ), (int) substr( $given[ $key ], 8, 2 ), (int) substr( $given[ $key ], 0, 4 ) ), "$where: $key is a date, or a time with a time zone" );
				$dates[ $name ] = $given[ $key ];
			}
		}
		$both = 2 === count( $dates );
		self::demand( ! $both || substr( $dates['validFrom'], 0, 10 ) <= substr( $dates['validThrough'], 0, 10 ), "$where: through is before from" );
		return $dates;
	}

	private static function filled( array $from, string $key ): bool {
		return isset( $from[ $key ] ) && is_string( $from[ $key ] ) && '' !== trim( $from[ $key ] );
	}

	private static function is_texts( $value ): bool {
		return is_array( $value ) && $value && ! array_filter( $value, fn( $text ) => ! is_string( $text ) || '' === trim( $text ) );
	}

	private static function is_https( $url ): bool {
		return is_string( $url ) && 0 === strpos( $url, 'https://' ) && strlen( $url ) > 8;
	}

	private static function demand( $holds, string $problem ): void {
		if ( ! $holds ) {
			throw new InvalidArgumentException( $problem );
		}
	}
}

}
