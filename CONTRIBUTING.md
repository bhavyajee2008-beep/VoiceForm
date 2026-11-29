# Contributing to VoiceForm

Thank you for your interest in improving **VoiceForm**! Contributions from the community are always welcome.

## Reporting Issues

- Check existing issues first to make sure the problem hasn't already been reported.
- Open a new issue using the **Bug Report** or **Feature Request** template under `.github/ISSUE_TEMPLATE/`.
- Include clear steps to reproduce, expected vs. actual behavior, browser/OS details, and screenshots if helpful.

## Submitting Pull Requests

1. **Fork & Clone** the repository:
   ```bash
   git clone https://github.com/bhavyajee2008-beep/VoiceForm.git
   cd VoiceForm
   ```
2. **Install dependencies:**
   ```bash
   npm install
   npm --prefix client install
   ```
3. **Create a feature branch** from `master` in your fork:
   ```bash
   git checkout -b fix/short-description
   ```
4. **Make your changes** cleanly and keep existing comments/docs intact.
5. **Verify tests & production build pass:**
   ```bash
   npm test
   npm run build
   ```
6. **Open a Pull Request** against `master` using the PR template and describe what changed and how you tested it.

Please follow the repository conventions and never commit `.env` files or API keys.
