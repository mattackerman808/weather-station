module weather/radio

go 1.27.5

require (
	github.com/eclipse/paho.mqtt.golang v1.5.2
	github.com/jpoirier/gortlsdr v0.0.0
)

require (
	github.com/gorilla/websocket v1.5.3 // indirect
	golang.org/x/net v0.55.0 // indirect
	golang.org/x/sync v0.19.0 // indirect
)

replace github.com/jpoirier/gortlsdr => ./third_party/gortlsdr
