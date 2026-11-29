const places = [
  ['01067', 'Dresden'], ['09111', 'Chemnitz'], ['04109', 'Leipzig'], ['20095', 'Hamburg'],
  ['10115', 'Berlin'], ['80331', 'München'], ['60311', 'Frankfurt am Main'], ['40213', 'Düsseldorf'],
  ['28195', 'Bremen'], ['66111', 'Saarbrücken'], ['99084', 'Erfurt'], ['24103', 'Kiel'],
  ['18055', 'Rostock'], ['39104', 'Magdeburg'], ['55116', 'Mainz'], ['30159', 'Hannover'],
  ['14467', 'Potsdam'], ['70173', 'Stuttgart'], ['50667', 'Köln'], ['45127', 'Essen'],
  ['44135', 'Dortmund'], ['37073', 'Göttingen'], ['93047', 'Regensburg'], ['90402', 'Nürnberg'],
  ['86150', 'Augsburg'], ['79098', 'Freiburg im Breisgau'], ['76133', 'Karlsruhe'], ['68159', 'Mannheim'],
  ['97070', 'Würzburg'], ['35037', 'Marburg'], ['57072', 'Siegen'], ['56068', 'Koblenz'],
  ['54290', 'Trier'], ['52062', 'Aachen'], ['48143', 'Münster'], ['33602', 'Bielefeld'],
  ['49074', 'Osnabrück'], ['26122', 'Oldenburg'], ['24937', 'Flensburg'], ['23552', 'Lübeck'],
  ['19053', 'Schwerin'], ['17489', 'Greifswald'], ['03046', 'Cottbus'], ['02826', 'Görlitz'],
  ['07743', 'Jena'], ['07545', 'Gera'], ['38440', 'Wolfsburg'], ['38100', 'Braunschweig'],
  ['06844', 'Dessau-Roßlau'], ['06618', 'Naumburg'], ['87435', 'Kempten'], ['78462', 'Konstanz'],
  ['89073', 'Ulm'], ['73430', 'Aalen'], ['94032', 'Passau'], ['95444', 'Bayreuth'],
  ['96047', 'Bamberg'], ['92224', 'Amberg'], ['85049', 'Ingolstadt'], ['83022', 'Rosenheim'],
  ['27612', 'Loxstedt'], ['27472', 'Cuxhaven'], ['25813', 'Husum'], ['24768', 'Rendsburg'],
  ['17235', 'Neustrelitz'], ['17033', 'Neubrandenburg'], ['14770', 'Brandenburg an der Havel'],
  ['16225', 'Eberswalde'], ['39576', 'Stendal'], ['38855', 'Wernigerode'], ['38640', 'Goslar'],
  ['36433', 'Bad Salzungen'], ['99817', 'Eisenach'], ['08371', 'Glauchau'], ['01796', 'Pirna'],
  ['66538', 'Neunkirchen'], ['67655', 'Kaiserslautern'], ['76829', 'Landau in der Pfalz'], ['79539', 'Lörrach']
]
const firstNames = ['Anna', 'Marlène', 'Jörg', 'Lea-Sophie', 'Özlem', 'Felix', 'Gülşen', 'Hanna', 'Mia', 'Leon', 'Clara', 'Rafael', 'Nora', 'Jonas', 'Émile', 'Tabea', 'Silke']
const lastNames = ['Muster', 'Beispiel', 'Atlas-Test', 'Demoperson', 'Fiktiv', 'Probedatensatz', 'Teststraße', 'Bühne-Test', 'Muster-Demo', 'Beispiel-Figur', 'Übungsprofil', 'Weiß-Demo', 'Beispiel Muster']
export const demoHeaders = ['Vorname', 'Nachname', 'Status', 'E-Mail', 'Straße und Hausnummer', 'PLZ', 'Ort']
export const demoPng = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGO0LD/PgA0wYRUdtBIALrsBj4dQCncAAAAASUVORK5CYII='
export const demoRows = Array.from({ length: 80 }, (_, index) => {
  const [postcode, city] = places[index === 1 ? 0 : Math.min(index, places.length - 1)]
  const first = firstNames[index % firstNames.length]
  const last = index === 68 ? 'Muster' : lastNames[Math.floor(index / 4) % lastNames.length]
  const status = index === 0 ? 'Pro' : index === 72 ? 'Classic' : index < 32 ? 'Classic' : index < 56 ? 'Premium' : index < 72 ? 'Excellent' : 'Pro'
  return [first, last, status, index === 78 ? '' : `atlas-demo-${index + 1}@example.com`, index === 79 ? '' : `Beispielweg ${index === 1 ? 1 : index + 1}`,
    index === 2 ? Number(postcode) : postcode, index === 79 ? 'Fiktivhausen' : city]
})
demoRows.push(
  ['Nika', 'Statusprobe', 'Unbekannt', 'atlas-bad-status@example.com', '', '10115', 'Berlin'],
  ['Toni', 'Mailprobe', 'Classic', 'keine-e-mail', '', '10115', 'Berlin'],
  ['Alva', 'PLZprobe', 'Premium', 'atlas-bad-zip@example.com', '', 'Berlin', 'Berlin'],
  ['Kim', 'Duplikatprobe', 'Pro', 'atlas-duplikat@example.com', '', '10115', 'Berlin'],
  ['Jan', 'Duplikatprobe', 'Pro', 'ATLAS-DUPLIKAT@example.com', '', '10115', 'Berlin']
)
