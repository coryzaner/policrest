# Framework packs

Policrest ships NIST CSF 2.0 and NIST SP 800-53 Rev. 5 because those publications are U.S. Government works in the public domain.

ISO/IEC 27001 and SOC 2 appear only as short paraphrases for mapping display. CIS Controls text is not included.

If your organization holds a license for another framework, import a pack you are allowed to use.

## Pack format

A pack is a JSON file that matches [`schemas/framework-pack.schema.json`](../schemas/framework-pack.schema.json).

See [`examples/framework-packs/example-pack.json`](../examples/framework-packs/example-pack.json).

## Import

1. Open **Settings** in a workspace, or the browser demo.
2. Choose **Import framework pack** and select the JSON file.
3. The pack is stored in this browser (demo) or in the workspace `settings.frameworkPacks` list (shared workspace).
4. Framework tabs and policy mapping then include the imported requirements.

Do not commit licensed framework text to this repository.
