# Security policy

## Reporting a vulnerability

Report it privately through
[GitHub Private Vulnerability Reporting](https://github.com/guelph-maps/guelph-bike-parking/security/advisories/new).
Please don't open an issue or pull request about it, or share details
publicly, until it is resolved or a disclosure date is agreed.

A useful report gives:

- What is affected: a page, file, release, or published tile URL
- The smallest steps that reproduce it
- What an attacker could do, and what they would need first
- A fix or mitigation, if you have one

This is for vulnerabilities in the map, its embeds, geolocation and offline
caching, or the data and deployment tooling. Ordinary display problems and
incorrect parking or map data belong in a
[bike parking correction](https://github.com/guelph-maps/guelph-bike-parking/issues/new?template=bike-parking-correction.yml)
or should be fixed in OpenStreetMap. Report flaws in upstream libraries and
services to them unless this project's use of them is the problem.

## Research

Good-faith research is welcome. Test against a local build or your own fork.
Don't load-test the live sites or the Overpass, Photon, OpenStreetMap tile,
GoatCounter, or GitHub services. Don't change production data, deployments, or
release assets.

## What to expect

There is no security team and no fixed response time. Reports are read, and
questions and progress stay in the private advisory. You can be credited
there if you like.
