import 'package:dio/browser.dart';
import 'package:dio/dio.dart';

/// Envoie les cookies (session et consentement) avec les requêtes vers l'API.
void configureAdapter(Dio dio) => dio.httpClientAdapter = BrowserHttpClientAdapter(withCredentials: true);
