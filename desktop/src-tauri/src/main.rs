// Release builds are GUI apps: without this Windows opens a console window behind the app, and closing it quits the app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
	maildesign_lib::run()
}
