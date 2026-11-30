import { randomInt, randomUUID } from "node:crypto";
import type { ShippingPlace, ShippingProvider, ShippingRate } from "../config/shipping.js";
import { distanceKm } from "../utils/geo.js";

type Service = {
  code: string;
  name: string;
  factor: number; // pengali tarif per kg reguler
  days: [number, number];
  cod: boolean;
};

const REGULAR_COURIERS: { code: string; name: string; services: Service[] }[] = [
  {
    code: "jne",
    name: "JNE",
    services: [
      { code: "REG", name: "Reguler", factor: 1, days: [2, 3], cod: true },
      { code: "YES", name: "Yakin Esok Sampai", factor: 1.8, days: [1, 1], cod: false },
    ],
  },
  {
    code: "jnt",
    name: "J&T Express",
    services: [{ code: "EZ", name: "Reguler", factor: 0.95, days: [2, 3], cod: true }],
  },
  {
    code: "spx",
    name: "SPX Express",
    services: [{ code: "STD", name: "Standard", factor: 0.9, days: [2, 4], cod: true }],
  },
  {
    code: "sicepat",
    name: "SiCepat",
    services: [
      { code: "REG", name: "Reguler", factor: 0.92, days: [2, 3], cod: true },
      { code: "BEST", name: "Besok Sampai Tujuan", factor: 1.6, days: [1, 1], cod: false },
    ],
  },
  {
    code: "anteraja",
    name: "AnterAja",
    services: [{ code: "REG", name: "Reguler", factor: 0.93, days: [2, 4], cod: true }],
  },
];

// Kurir instan dalam kota: tarif per km, tanpa COD
const INSTANT_COURIERS = [
  {
    code: "lalamove",
    name: "Lalamove",
    service: { code: "MOTOR", name: "Motor (instan)" },
    maxKm: 60,
    maxKg: 20,
    base: 12_000,
    perKm: 2_500,
  },
  {
    code: "gobox",
    name: "GoBox",
    service: { code: "PICKUP", name: "Pick Up (instan)" },
    maxKm: 40,
    maxKg: 1_000,
    base: 150_000,
    perKm: 6_000,
  },
];

const roundUp500 = (value: number) => Math.ceil(value / 500) * 500;

// Perkiraan jarak: koordinat kalau ada, kalau tidak dari kemiripan kode pos
export const estimateDistanceKm = (origin: ShippingPlace, destination: ShippingPlace) => {
  if (origin.coords && destination.coords) {
    return distanceKm(origin.coords, destination.coords);
  }
  const a = origin.postalCode ?? "";
  const b = destination.postalCode ?? "";
  if (a.length !== 5 || b.length !== 5) return 100;
  if (a.slice(0, 3) === b.slice(0, 3)) return 8;
  if (a.slice(0, 2) === b.slice(0, 2)) return 40;
  if (a[0] === b[0]) return 250;
  return 900;
};

const ratePerKg = (km: number) =>
  km <= 30 ? 9_000 : km <= 150 ? 13_000 : km <= 500 ? 20_000 : km <= 1_000 ? 28_000 : 38_000;

const extraDays = (km: number) => (km > 1_000 ? 2 : km > 500 ? 1 : 0);

const etdText = ([min, max]: [number, number]) =>
  min === max ? `${min} hari` : `${min}-${max} hari`;

export const mockRates = (
  origin: ShippingPlace,
  destination: ShippingPlace,
  weightGram: number
): ShippingRate[] => {
  const km = estimateDistanceKm(origin, destination);
  const kg = Math.max(1, Math.ceil(weightGram / 1000));

  const regular = REGULAR_COURIERS.flatMap((courier) =>
    courier.services.map((service) => ({
      courier_code: courier.code,
      courier_name: courier.name,
      service_code: service.code,
      service_name: service.name,
      price: roundUp500(kg * ratePerKg(km) * service.factor),
      etd: etdText([service.days[0] + extraDays(km), service.days[1] + extraDays(km)]),
      cod: service.cod,
    }))
  );

  const instant = INSTANT_COURIERS.filter(
    (courier) => km <= courier.maxKm && kg <= courier.maxKg
  ).map((courier) => ({
    courier_code: courier.code,
    courier_name: courier.name,
    service_code: courier.service.code,
    service_name: courier.service.name,
    price: roundUp500(courier.base + km * courier.perKm),
    etd: "Hari ini",
    cod: false,
  }));

  return [...instant, ...regular].sort((x, y) => x.price - y.price);
};

export const mockShippingProvider: ShippingProvider = {
  name: "mock",

  getRates: async ({ origin, destination, weightGram }) =>
    mockRates(origin, destination, weightGram),

  createShipment: async ({ courierCode }) => ({
    providerOrderId: `mock_${randomUUID()}`,
    trackingNumber: `${courierCode.toUpperCase()}MOCK${randomInt(10 ** 9, 10 ** 10)}`,
  }),

  cancelShipment: async () => {},
};
