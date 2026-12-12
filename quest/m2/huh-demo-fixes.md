# [XS] /huh demo fixes: repeated drops and the uplink meter

## Goal

On `/huh`, each Drop press in the transport demo drops its own packet, and the
track rack's uplink readout changes with every track toggle.

## Plan

Found re-reviewing [#300](https://github.com/moq-dev/moq.dev/pull/300) and
[#304](https://github.com/moq-dev/moq.dev/pull/304), checked against `main`:

- `drop()` in `src/components/huh/transport.tsx` adds
  `Math.ceil(t() / GAP)` to the `manual` set, so two presses within one send
  interval pick the same packet and the second does nothing. Reserve the next
  packet not already dropped. Its status text is also set once at drop time,
  so switching transport afterwards leaves it describing the old one; derive it
  from the last drop and the current transport.
- `rate()` in `src/components/huh/tracks.tsx` rounds totals to one decimal of
  Mbps, so toggling `controls.json` on the TV preset (4,630 to 4,638 kbps)
  shows `4.6 Mbps` both times (the bar already moves). Show the uplink text in kbps.
