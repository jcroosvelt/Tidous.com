import { fileURLToPath } from 'node:url';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { open, type CountryResponse, type Reader } from 'maxmind';
import { CONFIG, type Config } from '../../config/env.js';

export const currencyFor = (country: string | null): 'HTG' | 'USD' => (country === 'HT' ? 'HTG' : 'USD');

/** Pays estimé à partir de l'adresse IP, avec une base locale (aucune IP envoyée à un tiers). */
@Injectable()
export class GeoService implements OnModuleInit {
  private reader: Reader<CountryResponse>;

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  async onModuleInit() {
    // Chemin écrit en toutes lettres : l'hébergeur n'emporte que les fichiers qu'il voit référencés.
    const path = fileURLToPath(new URL('../../../node_modules/@ip-location-db/geo-whois-asn-country-mmdb/geo-whois-asn-country.mmdb', import.meta.url));
    this.reader = await open<CountryResponse>(path);
  }

  country(ip: string): string | null {
    if (this.config.geoOverride) return this.config.geoOverride;
    const record = this.reader.get(ip.replace(/^::ffff:/, '')) as { country_code?: string; country?: { iso_code?: string } } | null;
    return record?.country?.iso_code ?? record?.country_code ?? null;
  }
}
