Pod::Spec.new do |s|
  s.name = 'LocalOAuthCallback'
  s.version = '0.1.0'
  s.summary = 'Loopback OAuth callback for Praxis'
  s.description = 'Receives a short-lived OAuth callback on the local device.'
  s.author = 'Praxis'
  s.homepage = 'https://www.belo.app/agentic'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
