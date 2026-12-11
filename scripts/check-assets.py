#!/usr/bin/env python3
"""Check that Angular's production bootstrap works with our self-only script CSP."""
from html.parser import HTMLParser
from pathlib import Path


class Bootstrap(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inline_scripts = 0
        self.stylesheets = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' and 'src' not in attrs and attrs.get('type', '') in (
            '', 'module', 'text/javascript', 'application/javascript'
        ):
            self.inline_scripts += 1
        if tag == 'link' and attrs.get('rel') == 'stylesheet' and attrs.get('media', 'all') != 'print':
            self.stylesheets += 1


assets = Path(__file__).resolve().parent.parent / 'frontend/dist/relay/browser'
bootstrap = Bootstrap()
bootstrap.feed((assets / 'index.html').read_text())
assert bootstrap.inline_scripts == 0, 'Executable inline scripts are blocked by the deployed CSP'
assert bootstrap.stylesheets > 0, 'Styles must load without a CSP-blocked inline media switch'
assert "script-src 'self';" in (assets / '_headers').read_text(), 'Keep the self-only script policy'
print('Production bootstrap and stylesheet loading are compatible with the deployed CSP.')
