export default {
  fields: {
    name: 'Název',
    number: 'Číslo',
    elevation: 'Výšková úroveň',
    building: 'Budova',
    rooms: 'Místnosti',
  },
  tabs: {
    devices: 'Zařízení',
    plan: 'Půdorys',
    rooms: 'Místnosti',
  },
  form: {
    floor: 'Podlaží',
    namePlaceholder: 'Přízemí',
    numberRequired: 'Zadejte číslo podlaží',
    numberHint: '0 pro přízemí, záporná čísla pro suterén',
    elevationHint: 'Výška podlahy v metrech, nepovinné',
    elevationInvalid: 'Zadejte počet metrů, například 3,5',
  },
  new: {
    title: 'Nové podlaží',
    submit: 'Vytvořit podlaží',
    submitting: 'Vytvářím…',
    couldNotCreate: 'Podlaží se nepodařilo vytvořit',
    notCreated: 'Podlaží nebylo vytvořeno',
    created: 'Podlaží {{name}} bylo vytvořeno',
  },
  edit: {
    title: 'Upravit {{name}}',
    notUpdated: 'Podlaží nebylo upraveno',
    updated: 'Podlaží upraveno',
  },
  detail: {
    back: 'Zpět na budovu',
    backToFloor: 'Zpět na podlaží',
    notFound: 'Toto podlaží neexistuje, nebo k němu nemáte přístup.',
    edit: 'Upravit podlaží',
    frame: 'Ukázat na mapě',
    status: 'Stav podlaží',
    stayed: 'Podlaží {{name}} zůstalo beze změny',
    statusChanged: 'Stav podlaží {{name}} změněn na: {{status}}',
    noRooms: 'Na tomto podlaží zatím nejsou žádné místnosti.',
    addRoom: 'Přidat místnost',
    noOutline: ' · nezakreslená',
  },
  map: {
    background: 'Podkladová mapa',
  },
  switcher: {
    label: 'Podlaží',
  },
  delete: {
    label: 'Smazat podlaží',
    title: 'Smazat {{name}}?',
    description:
      'Mazání slouží k opravě chyb, třeba duplicity nebo omylem přidaného podlaží. Pokud podlaží přestalo sloužit, nastavte mu raději stav {{decommissioned}}: zůstane mu historie a půjde dál vyhledat. Dokud jsou na podlaží místnosti, smazání se odmítne. Odsud to nelze vrátit.',
    stillThere: 'Podlaží {{name}} stále existuje',
    deleted: 'Podlaží {{name}} bylo smazáno',
  },
}
