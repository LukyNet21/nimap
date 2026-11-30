export default {
  fields: {
    name: 'Name',
    number: 'Number',
    elevation: 'Elevation',
    building: 'Building',
    rooms: 'Rooms',
  },
  tabs: {
    devices: 'Devices',
    plan: 'Floor plan',
    rooms: 'Rooms',
  },
  form: {
    floor: 'Floor',
    namePlaceholder: 'Ground floor',
    numberRequired: 'Enter the floor number',
    numberHint: '0 for the ground floor, negative for basements',
    elevationHint: 'Height of the floor level in metres, optional',
    elevationInvalid: 'Enter a number of metres, such as 3.5',
  },
  new: {
    title: 'New floor',
    submit: 'Create floor',
    submitting: 'Creating…',
    couldNotCreate: 'Could not create the floor',
    notCreated: 'The floor was not created',
    created: '{{name}} was created',
  },
  edit: {
    title: 'Edit {{name}}',
    notUpdated: 'The floor was not updated',
    updated: 'Floor updated',
  },
  detail: {
    back: 'Back to building',
    backToFloor: 'Back to floor',
    notFound: "This floor doesn't exist, or you don't have access to it.",
    edit: 'Edit floor',
    frame: 'Show on the map',
    status: 'Floor status',
    stayed: '{{name}} stayed as it was',
    statusChanged: '{{name}} is now {{status}}',
    noRooms: 'No rooms on this floor yet.',
    addRoom: 'Add room',
    noOutline: ' · not drawn',
  },
  map: {
    background: 'Background map',
  },
  switcher: {
    label: 'Floors',
  },
  delete: {
    label: 'Delete floor',
    title: 'Delete {{name}}?',
    description:
      "Deleting is for fixing mistakes: a duplicate, or a floor added by accident. If the floor went out of service, set its status to {{decommissioned}} instead: it keeps its history and stays searchable. Deletion is refused while rooms are on the floor, and you can't undo it from here.",
    stillThere: '{{name}} is still there',
    deleted: '{{name}} was deleted',
  },
}
