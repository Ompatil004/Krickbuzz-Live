/**
 * Returns service health status.
 *
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export function getHealth(_req, res) {
  res.status(200).json({ status: 'ok' });
}
