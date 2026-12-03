.DEFAULT_GOAL := help

VERSION := $(shell node -p "require('./package.json').version")
RELEASE_DIR := release
BUNDLE_DIR := build/mcpb
PORT ?= 3000

.PHONY: help install build typecheck lint format format-check test test-e2e check run-stdio run-http inspector bundle clean

help: ## Show available targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-13s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: ## Install dependencies from package-lock.json
	npm ci

build: ## Compile TypeScript into dist/
	npm run build

typecheck: ## Type-check sources and tests
	npm run typecheck

lint: ## Lint sources and tests (oxlint, type-aware)
	npm run lint

format: ## Format the code and docs (Prettier)
	npm run format

format-check: ## Check formatting without changing files
	npm run format:check

test: ## Run tests against an in-memory fake of the API (no network, no key)
	npm test

test-e2e: ## Run tests against the live API; needs DM_E2E_KEY
	@test -n "$$DM_E2E_KEY" || { echo "Set DM_E2E_KEY to a Distancematrix.ai API key."; exit 1; }
	npm run build
	npm run test:e2e

check: lint format-check typecheck test ## Lint, check formatting, type-check and test (what CI runs)

run-stdio: build ## Start the local stdio server; needs DISTANCEMATRIX_API_KEY
	node dist/stdio.js

run-http: build ## Start the remote server on 127.0.0.1 (PORT, default 3000)
	PORT=$(PORT) node dist/http.js

inspector: build ## Open MCP Inspector on the stdio server; needs DISTANCEMATRIX_API_KEY
	@test -n "$$DISTANCEMATRIX_API_KEY" || { echo "Set DISTANCEMATRIX_API_KEY to a Distancematrix.ai API key."; exit 1; }
	npx -y @modelcontextprotocol/inspector --web -e DISTANCEMATRIX_API_KEY="$$DISTANCEMATRIX_API_KEY" node dist/stdio.js

bundle: build ## Build the Claude Desktop bundle (.mcpb) into release/
	rm -rf $(BUNDLE_DIR)
	mkdir -p $(BUNDLE_DIR) $(RELEASE_DIR)
	cp -R dist package.json package-lock.json LICENSE README.md $(BUNDLE_DIR)/
	find $(BUNDLE_DIR)/dist -name '*.map' -delete
	node -e "const m = require('./mcpb/manifest.json'); m.version = '$(VERSION)'; require('node:fs').writeFileSync('$(BUNDLE_DIR)/manifest.json', JSON.stringify(m, null, 2) + '\n')"
	cd $(BUNDLE_DIR) && npm ci --omit=dev --ignore-scripts --no-audit --no-fund
	npx mcpb validate $(BUNDLE_DIR)/manifest.json
	npx mcpb pack $(BUNDLE_DIR) $(RELEASE_DIR)/distancematrix-mcp-$(VERSION).mcpb

clean: ## Remove build output and release artifacts
	rm -rf dist build $(RELEASE_DIR)
