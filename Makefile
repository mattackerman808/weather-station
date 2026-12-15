# Debian packages for the 808 apt repo, built and published by CI
# (.github/workflows/publish.yml) on every merge to main.
#
#   make weather-deb VERSION=x   the app, arch all       (needs Node)
#   make wxradio-deb VERSION=x   the receiver, arm64     (needs Go, librtlsdr-dev;
#                                CC=aarch64-linux-gnu-gcc to cross-compile)

VERSION ?= $(shell date +%Y%m%d.%H%M%S)
APP     := build/weather_$(VERSION)_all
RADIO   := build/wxradio_$(VERSION)_arm64

.PHONY: weather-deb wxradio-deb clean

weather-deb:
	rm -rf $(APP)
	mkdir -p $(APP)/opt/weather/server $(APP)/opt/weather/web $(APP)/usr/share/weather
	npm ci
	npm run build
	cp -a server/dist $(APP)/opt/weather/server/dist
	cp -a web/build $(APP)/opt/weather/web/build
	# Runtime deps only, all pure JS (SQLite is node:sqlite), hence arch all.
	cp server/package.json $(APP)/opt/weather/package.json
	cd $(APP)/opt/weather && npm install --omit=dev --omit=optional \
		--no-audit --no-fund --ignore-scripts --no-package-lock
	cp -a packaging/weather/DEBIAN packaging/weather/lib $(APP)/
	cp .env.example $(APP)/usr/share/weather/weather.env.example
	sed -i 's/{{VERSION}}/$(VERSION)/' $(APP)/DEBIAN/control
	dpkg-deb --build --root-owner-group $(APP)

wxradio-deb:
	rm -rf $(RADIO)
	mkdir -p $(RADIO)/usr/bin $(RADIO)/usr/share/doc/wxradio
	cp -a packaging/wxradio/DEBIAN packaging/wxradio/lib $(RADIO)/
	cd radio && CGO_ENABLED=1 GOOS=linux GOARCH=arm64 go build -trimpath -buildvcs=false -ldflags=-s -o ../$(RADIO)/usr/bin/wxradio .
	# The apt repo is public and this is GPL code: ship the source with it.
	tar -C radio -czf $(RADIO)/usr/share/doc/wxradio/source.tar.gz .
	cp radio/LICENSE $(RADIO)/usr/share/doc/wxradio/copyright
	sed -i 's/{{VERSION}}/$(VERSION)/' $(RADIO)/DEBIAN/control
	dpkg-deb --build --root-owner-group $(RADIO)

clean:
	rm -rf build
