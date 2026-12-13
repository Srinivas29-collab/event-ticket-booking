export function createAuthController(authService) {
  return {
    register(req, res) {
      res.status(201).json({ user: authService.register(req.body) });
    },
    login(req, res) {
      res.json(authService.login(req.body));
    },
    me(req, res) {
      res.json({ user: req.user });
    },
  };
}
