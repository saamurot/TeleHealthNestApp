import {
  BadRequestException,
  Body,
  Controller,
  Get,
  InternalServerErrorException,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CreateSquarePaymentDto } from './dto/create-square-payment.dto';
import { DownloadPdfDto } from './dto/download-pdf.dto';
import { StartVonageArchiveDto } from './dto/start-vonage-archive.dto';
import { AppService } from './app.service';
import axios from 'axios';
import { Response } from 'express';

import * as pdf from 'html-pdf-node';

//vonage
import { Auth } from '@vonage/auth';
const { Vonage } = require('@vonage/server-sdk');
import { MediaMode } from '@vonage/video';
import { v4 as uuidv4 } from 'uuid';

@Controller()
export class AppController {
  private vonage: any;
  private vonageApplicationId: string;
  private vonagePrivateKeyPath: string;

  constructor(
    private readonly appService: AppService,
    private readonly configService: ConfigService,
  ) {
    this.vonageApplicationId = this.configService.get<string>(
      'VONAGE_APPLICATION_ID',
    );
    this.vonagePrivateKeyPath = this.configService.get<string>(
      'VONAGE_PRIVATE_KEY_PATH',
    );

    const credentials = new Auth({
      applicationId: this.vonageApplicationId,
      privateKey: this.vonagePrivateKeyPath,
    });
    this.vonage = new Vonage(credentials);
  }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('/CreateVonageSession')
  async CreateVonageSession() {
    try {
      const response = await this.vonage.video.createSession({
        mediaMode: MediaMode.ROUTED, // Or MediaMode.RELAYED
      });
      console.log('Vonage Session created successfully:');
      console.log('Session ID:', response);

      const options = {
        role: 'moderator',
        expireTime: (new Date().getTime() / 1000 + 7) * 24 * 60 * 60, // in one week
        data: 'name=Johnny',
        initialLayoutClassList: ['focus'],
      };
      const token = this.vonage.video.generateClientToken(
        response.sessionId,
        options,
      );
      return { sessionID: response.sessionId, token: token };
    } catch (error) {
      console.error('Error creating Vonage Session:', error);
      throw new InternalServerErrorException('Failed to create Vonage session.');
    }
  }

  @Post('/startVonageArchive')
  async startVonageArchive(@Body() data: StartVonageArchiveDto) {
    try {
      return await this.vonage.video.startArchive(data.sessionId, {
        name: data.archiveName,
        outputMode: 'composed',
      });
    } catch (error) {
      console.error('Error starting archive:', error);
      throw new InternalServerErrorException('Failed to start archive.');
    }
  }

  @Get('/stopVonageArchive')
  async stopVonageArchive(@Query('archiveId') archiveId: string) {
    try {
      await this.vonage.video.stopArchive(archiveId);
      return { message: 'Stopped' };
    } catch (error) {
      console.error('Error stopping archive:', error);
      throw new InternalServerErrorException('Failed to stop archive.');
    }
  }

  @Get('/getVonageArchive')
  async getVonageArchive(@Query('archiveId') archiveId: string) {
    try {
      return await this.vonage.video.getArchive(archiveId);
    } catch (error) {
      console.error('Error getting archive:', error);
      throw new InternalServerErrorException('Failed to get archive.');
    }
  }

  @Get('/downloadRecording')
  async downloadRecording(
    @Query('archiveId') archiveId: string,
    @Res() res: Response,
  ) {
    try {
      const archive = await this.vonage.video.getArchive(archiveId);
      if (!archive || !archive.url) {
        throw new BadRequestException(
          'Archive not found or not available for download.',
        );
      }

      const archiveUrl = new URL(archive.url);
      const allowedHostnames = ['s3.amazonaws.com'];
      if (
        !allowedHostnames.some((hostname) =>
          archiveUrl.hostname.endsWith(hostname),
        )
      ) {
        throw new BadRequestException('Invalid archive URL.');
      }

      const response = await axios.get(archiveUrl.href, {
        responseType: 'stream',
      });

      res.set({
        'Content-Type':
          response.headers['content-type'] || 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="archive.mp4"',
      });
      response.data.pipe(res);
    } catch (error) {
      console.error('Failed to download archive:', error);
      throw new InternalServerErrorException('Failed to download archive.');
    }
  }

  @Post('downloadPdf')
  async downloadPdf(@Body() body: DownloadPdfDto, @Res() res: Response) {
    const file = { content: body.html };
    const options = {
      format: 'A4',
      landscape: body?.type === 'l',
      printBackground: true,
      displayHeaderFooter: false,
      margin: { top: '25px', bottom: '25px', right: '25px', left: '25px' },
    };

    try {
      const buffer = await pdf.generatePdf(file, options);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="example.pdf"');
      res.end(buffer);
    } catch (err) {
      console.error('PDF generation failed:', err);
      throw new InternalServerErrorException('Failed to generate PDF.');
    }
  }

  @Post('/createSquarePayment')
  async createSquarePayment(@Body() body: CreateSquarePaymentDto) {
    try {
      const accessToken = this.configService.get<string>('SQUARE_ACCESS_TOKEN');
      const locationId = this.configService.get<string>('SQUARE_LOCATION_ID');
      const squareApiUrl = this.configService.get<string>('SQUARE_API_URL');

      const response = await axios.post(
        squareApiUrl,
        {
          source_id: body.nonce,
          idempotency_key: uuidv4(),
          amount_money: {
            amount: body.amount,
            currency: 'AUD',
          },
          location_id: locationId,
        },
        {
          headers: {
            'Square-Version': '2023-05-17',
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        },
      );

      return response.data.payment;
    } catch (err: any) {
      const errors =
        err.response?.data?.errors?.map((e: any) => e.detail).join(', ') ||
        err.message;
      throw new BadRequestException(errors);
    }
  }

}
