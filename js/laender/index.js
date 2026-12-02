// Automatisch erzeugt von tools/build-laender.mjs
export const LAENDER = {
 "alaska": {
  "name": "Alaska",
  "cities": 17,
  "capital": "Anchorage",
  "regions": 5
 },
 "nwt": {
  "name": "Nordwest-Territorium",
  "cities": 18,
  "capital": "Yellowknife",
  "regions": 5
 },
 "groenland": {
  "name": "Grönland",
  "cities": 13,
  "capital": "Nuuk",
  "regions": 3
 },
 "alberta": {
  "name": "Alberta",
  "cities": 16,
  "capital": "Vancouver",
  "regions": 5
 },
 "ontario": {
  "name": "Ontario",
  "cities": 17,
  "capital": "Toronto",
  "regions": 5
 },
 "quebec": {
  "name": "Québec",
  "cities": 18,
  "capital": "Ottawa",
  "regions": 5
 },
 "westusa": {
  "name": "West-USA",
  "cities": 19,
  "capital": "Los Angeles",
  "regions": 5
 },
 "ostusa": {
  "name": "Ost-USA",
  "cities": 22,
  "capital": "Washington",
  "regions": 5
 },
 "mittelamerika": {
  "name": "Mittelamerika",
  "cities": 21,
  "capital": "Mexiko-Stadt",
  "regions": 5
 },
 "venezuela": {
  "name": "Venezuela",
  "cities": 17,
  "capital": "Caracas",
  "regions": 5
 },
 "peru": {
  "name": "Peru",
  "cities": 18,
  "capital": "Lima",
  "regions": 5
 },
 "brasilien": {
  "name": "Brasilien",
  "cities": 22,
  "capital": "Brasília",
  "regions": 5
 },
 "argentinien": {
  "name": "Argentinien",
  "cities": 21,
  "capital": "Buenos Aires",
  "regions": 5
 },
 "island": {
  "name": "Island",
  "cities": 12,
  "capital": "Reykjavík",
  "regions": 3
 },
 "britannien": {
  "name": "Britannien",
  "cities": 12,
  "capital": "London",
  "regions": 4
 },
 "skandinavien": {
  "name": "Skandinavien",
  "cities": 20,
  "capital": "Stockholm",
  "regions": 5
 },
 "nordeuropa": {
  "name": "Nordeuropa",
  "cities": 22,
  "capital": "Berlin",
  "regions": 5
 },
 "westeuropa": {
  "name": "Westeuropa",
  "cities": 21,
  "capital": "Paris",
  "regions": 5
 },
 "suedeuropa": {
  "name": "Südeuropa",
  "cities": 22,
  "capital": "Rom",
  "regions": 5
 },
 "ukraine": {
  "name": "Ukraine",
  "cities": 22,
  "capital": "Moskau",
  "regions": 5
 },
 "nordafrika": {
  "name": "Nordafrika",
  "cities": 22,
  "capital": "Algier",
  "regions": 5
 },
 "aegypten": {
  "name": "Ägypten",
  "cities": 16,
  "capital": "Kairo",
  "regions": 5
 },
 "ostafrika": {
  "name": "Ostafrika",
  "cities": 20,
  "capital": "Addis Abeba",
  "regions": 5
 },
 "kongo": {
  "name": "Kongo",
  "cities": 18,
  "capital": "Kinshasa",
  "regions": 5
 },
 "suedafrika": {
  "name": "Südafrika",
  "cities": 20,
  "capital": "Johannesburg",
  "regions": 5
 },
 "madagaskar": {
  "name": "Madagaskar",
  "cities": 11,
  "capital": "Antananarivo",
  "regions": 3
 },
 "ural": {
  "name": "Ural",
  "cities": 20,
  "capital": "Jekaterinburg",
  "regions": 5
 },
 "sibirien": {
  "name": "Sibirien",
  "cities": 16,
  "capital": "Krasnojarsk",
  "regions": 4
 },
 "jakutsk": {
  "name": "Jakutsk",
  "cities": 16,
  "capital": "Jakutsk",
  "regions": 5
 },
 "irkutsk": {
  "name": "Irkutsk",
  "cities": 16,
  "capital": "Wladiwostok",
  "regions": 4
 },
 "kamtschatka": {
  "name": "Kamtschatka",
  "cities": 14,
  "capital": "Petropawlowsk",
  "regions": 4
 },
 "mongolei": {
  "name": "Mongolei",
  "cities": 14,
  "capital": "Ulan Bator",
  "regions": 4
 },
 "japan": {
  "name": "Japan",
  "cities": 12,
  "capital": "Tokio",
  "regions": 3
 },
 "china": {
  "name": "China",
  "cities": 23,
  "capital": "Peking",
  "regions": 5
 },
 "afghanistan": {
  "name": "Afghanistan",
  "cities": 20,
  "capital": "Kabul",
  "regions": 5
 },
 "nahost": {
  "name": "Naher Osten",
  "cities": 22,
  "capital": "Istanbul",
  "regions": 5
 },
 "indien": {
  "name": "Indien",
  "cities": 22,
  "capital": "Neu-Delhi",
  "regions": 5
 },
 "siam": {
  "name": "Siam",
  "cities": 21,
  "capital": "Bangkok",
  "regions": 5
 },
 "indonesien": {
  "name": "Indonesien",
  "cities": 21,
  "capital": "Jakarta",
  "regions": 5
 },
 "neuguinea": {
  "name": "Neuguinea",
  "cities": 12,
  "capital": "Port Moresby",
  "regions": 3
 },
 "westaustralien": {
  "name": "West-Australien",
  "cities": 15,
  "capital": "Perth",
  "regions": 4
 },
 "ostaustralien": {
  "name": "Ost-Australien",
  "cities": 17,
  "capital": "Sydney",
  "regions": 5
 }
};
export const loadLand = id => import('./' + id + '.js').then(m => m.default);
