# Contributing to Berry

Thank you for helping improve Berry. Bug reports, thoughtful suggestions and documentation corrections are welcome.

## Before you start

- Search [existing issues](../../issues) to see if your idea or problem has already been reported.
- For substantial changes, open an issue first to discuss the approach.
- Berry's source is currently **all rights reserved**. Public visibility does not by itself grant a license to use, modify or redistribute the code. Contact the maintainers if you need permission.

## Report a problem

[Open an issue](../../issues/new) and include:

1. What you expected and what happened.
2. Steps to reproduce the problem.
3. Your Windows version and Berry version.
4. Screenshots or error details, if useful.

Please remove personal information, API keys, passwords, vault data and private documents before sharing.

## Development

Use Node.js 20 or newer, npm and Git. After cloning the repository, run:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

See the [README](README.md) and [build guide](release/Orsen-Folio-Build-Guide.md) for more information. Some historical documentation refers to Orsen Folio, Berry's previous name.

## Suggest a change

Describe the problem and proposed solution clearly. If you submit a pull request, keep it focused, explain the changes and include relevant test results. Do not include secrets or real user data.

## Security issues

Please avoid publishing exploit details or private data in a public issue. Contact Orsen Labs through [orsenlabs.com](https://orsenlabs.com/) to report sensitive security concerns.
