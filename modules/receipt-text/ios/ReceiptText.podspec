Pod::Spec.new do |s|
  s.name           = 'ReceiptText'
  s.version        = '1.0.0'
  s.summary        = 'Reads the printed text on a receipt photo, on the phone'
  s.description    = 'Apple Vision text recognition for a receipt photo: every piece of text with the corners of its box.'
  s.license        = 'MIT'
  s.author         = 'Tab Rat'
  s.homepage       = 'https://github.com/lauramooo/tabrat'
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/lauramooo/tabrat.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
