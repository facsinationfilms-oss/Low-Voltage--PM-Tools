# Switch to QuaField tests
Run from this folder, with APP_DIR set to a checkout of gh-pages:
    python3 make.py && APP_DIR=/path/to/gh-pages node test.js && APP_DIR=/path/to/gh-pages python3 ui.py
