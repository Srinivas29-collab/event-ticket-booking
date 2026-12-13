export function createEventController(eventService) {
  return {
    create: (req, res) => res.status(201).json({ event: eventService.createEvent(req.body) }),
    list: (_req, res) => res.json({ events: eventService.listUpcoming() }),
    search: (req, res) => res.json({ events: eventService.search(req.query) }),
    get: (req, res) => res.json({ event: eventService.getEvent(req.params.id) }),
    update: (req, res) => res.json({ event: eventService.updateEvent(req.params.id, req.body) }),
    remove: (req, res) => { eventService.deleteEvent(req.params.id); res.status(204).end(); },
  };
}
